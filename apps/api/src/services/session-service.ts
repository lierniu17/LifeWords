// Service layer — session lifecycle: create, load, end.
//
// No HTTP types live here. The route maps the three outcomes onto status
// codes; the service only knows "unknown scene", "rate limited" and success.
//
// Identity: `learnerId` is a partition key supplied by the client. The service
// never verifies it beyond non-emptiness (AC-1).

import { randomUUID } from "node:crypto";
import {
  buildScenePrimingUnit,
  buildSessionSummary,
  type EmotionalSignal,
  inferEmotionalSignal,
  litWordsFromEvidence,
  type SessionSummary,
  type UserChoiceKind,
  wordAt,
} from "@app/shared";
import type { Db } from "../db/client.ts";
import { ensureLearner } from "../repositories/learner-repository.ts";
import { listEvidenceBySession } from "../repositories/mastery-evidence-repository.ts";
import {
  ensureSceneProgress,
  findSceneProgress,
  type SceneProgressRecord,
} from "../repositories/scene-progress-repository.ts";
import {
  createSession,
  endSession as endSessionRow,
  findSession,
  type SessionRecord,
} from "../repositories/session-repository.ts";
import { findSummary, insertSummary } from "../repositories/session-summary-repository.ts";
import { isKnownScene } from "./asset-catalog.ts";
import { checkSessionStart, reconcileConcurrency } from "./rate-limit-service.ts";
import { appendSessionEvents } from "./session-event-service.ts";
import { recordSessionEnded, recordSessionStarted } from "./telemetry-service.ts";

export interface CreateSessionInput {
  learnerId: string;
  sceneId: string;
  ip: string | null;
  now?: Date;
}

export type CreateSessionResult =
  | {
      ok: true;
      session: SessionRecord;
      lastEventId: number;
      /** The stored group boundary, returned so the client can resume (AC-24). */
      progress: SceneProgressRecord;
    }
  | { ok: false; reason: "unknown_scene" }
  | {
      ok: false;
      reason: "rate_limited";
      dimension: string;
      /** Voice-friendly sentence, ready to be spoken (AC-28). */
      message: string;
    };

export async function startSession(
  db: Db,
  input: CreateSessionInput,
): Promise<CreateSessionResult> {
  const now = input.now ?? new Date();

  if (!isKnownScene(input.sceneId)) {
    return { ok: false, reason: "unknown_scene" };
  }

  await ensureLearner(db, input.learnerId, now);

  const limit = await checkSessionStart(db, {
    learnerId: input.learnerId,
    ip: input.ip,
    now,
  });
  if (!limit.allowed) {
    return {
      ok: false,
      reason: "rate_limited",
      dimension: limit.dimension,
      message: limit.message,
    };
  }

  const session = await createSession(db, {
    sessionId: randomUUID(),
    learnerId: input.learnerId,
    sceneId: input.sceneId,
    ip: input.ip,
    startedAt: now,
  });

  const firstWord = wordAt({ groupIndex: 1, wordIndex: 0 });
  if (!firstWord) throw new Error("phase-1 content has no first word");
  const progress = await ensureSceneProgress(db, {
    learnerId: input.learnerId,
    sceneId: input.sceneId,
    groupIndex: 1,
    wordIndex: 0,
    currentWord: firstWord.word,
    stage: "scene_priming",
  });
  // If this learner already had progress (returning device), ensureSceneProgress
  // keeps it; AC-24 restores from the stored group boundary rather than
  // restarting. The record is returned with the session so the client does not
  // need a second request before it can show the resume card.

  const priming = buildScenePrimingUnit(input.sceneId);
  const at = now.getTime();
  const events = await appendSessionEvents(db, session.session_id, [
    { type: "thinking", at, text: "正在准备来电场景…" },
    {
      type: "content",
      at: at + 1,
      text: priming.agent_script.map((segment) => segment.text).join(" "),
    },
    { type: "status", at: at + 2, state: "priming" },
  ]);

  await recordSessionStarted(db, {
    sessionId: session.session_id,
    learnerId: input.learnerId,
    sceneId: input.sceneId,
  });
  await reconcileConcurrency(db, { learnerId: input.learnerId, ip: input.ip, now });

  const lastEvent = events[events.length - 1];
  return {
    ok: true,
    session,
    lastEventId: lastEvent ? Number(lastEvent.id) : 0,
    progress,
  };
}

export async function loadSession(db: Db, sessionId: string): Promise<SessionRecord | null> {
  return findSession(db, sessionId);
}

export interface EndSessionInput {
  reason: Exclude<UserChoiceKind, "selected_scene">;
  silenceTimeouts?: number;
  explicitFatigue?: boolean;
  now?: Date;
}

export type EndSessionResult =
  | { ok: true; summary: SessionSummary; alreadyEnded: boolean }
  | { ok: false; reason: "not_found" };

export async function finishSession(
  db: Db,
  sessionId: string,
  input: EndSessionInput,
): Promise<EndSessionResult> {
  const session = await findSession(db, sessionId);
  if (!session) return { ok: false, reason: "not_found" };

  const existing = await findSummary(db, sessionId);
  if (existing) {
    return { ok: true, summary: existing, alreadyEnded: true };
  }

  const now = input.now ?? new Date();
  const evidence = await listEvidenceBySession(db, sessionId);
  const emotionalSignal: EmotionalSignal = inferEmotionalSignal({
    silenceTimeouts: input.silenceTimeouts ?? 0,
    completed: input.reason === "completed",
    endedEarly: input.reason === "ended_early",
    explicitFatigue: input.explicitFatigue ?? false,
  });

  const summary = buildSessionSummary({
    session_id: sessionId,
    date: now.getTime(),
    scene_id: session.scene_id,
    evidence,
    user_choice: input.reason,
    emotional_signal: emotionalSignal,
  });

  const stored = await insertSummary(db, { ...summary, learner_id: session.learner_id });

  const litWords = litWordsFromEvidence(evidence);
  await appendSessionEvents(db, sessionId, [
    { type: "done", at: now.getTime(), lit_words: litWords },
  ]);

  await endSessionRow(db, sessionId, input.reason, now);

  await recordSessionEnded(db, {
    sessionId,
    learnerId: session.learner_id,
    reason: input.reason,
    durationMs: now.getTime() - session.started_at,
    completed: input.reason === "completed",
    fallbackCount: stored.fallback_count,
  });
  await reconcileConcurrency(db, {
    learnerId: session.learner_id,
    ip: session.ip,
    now,
  });

  return { ok: true, summary: stored, alreadyEnded: false };
}

/** Progress is read by the SSE/route layer for a resume header, not enforced here. */
export async function currentProgress(db: Db, learnerId: string, sceneId: string) {
  return findSceneProgress(db, learnerId, sceneId);
}
