// Small, pure-ish helpers for one teaching turn.
//
// Split out of session-turn-service.ts to keep every file under 500 lines. The
// functions here either translate transport data (base64 -> AudioChunk) or
// assemble the response/SSE shapes; none of them decides a teaching judgement.

import {
  type AudioChunk,
  buildScenePrimingUnit,
  buildTeachingUnit,
  litWordsFromEvidence,
  type MasteryEvidence,
  strugglingWordsFromEvidence,
  type TeachingStage,
} from "@app/shared";
import type { z } from "zod";
import type { Db } from "../db/client.ts";
import { listEvidenceBySession } from "../repositories/mastery-evidence-repository.ts";
import {
  findSceneProgress,
  type SceneProgressRecord,
} from "../repositories/scene-progress-repository.ts";
import { findSession } from "../repositories/session-repository.ts";
import type { SessionTurnResultSchema } from "../schemas/turns.ts";
import { appendSessionEvents } from "./session-event-service.ts";

export type TurnResult = z.infer<typeof SessionTurnResultSchema>;

export function encodingFor(mimeType: string): AudioChunk["encoding"] {
  const lower = mimeType.toLowerCase();
  if (lower.includes("webm")) return "webm-opus";
  if (lower.includes("wav")) return "wav";
  if (lower.includes("mpeg") || lower.includes("mp3")) return "mp3";
  if (lower.includes("pcm") || lower.includes("l16")) return "pcm16";
  // Never guess: mp4 labelled as PCM is noise the recogniser hears as silence.
  return "unknown";
}

export function decodeAudio(base64: string, mimeType: string) {
  return {
    data: new Uint8Array(Buffer.from(base64, "base64")),
    encoding: encodingFor(mimeType),
  };
}

export function scriptFor(progress: SceneProgressRecord, sceneId: string): string {
  if (progress.stage === "scene_priming") {
    return buildScenePrimingUnit(sceneId)
      .agent_script.map((segment) => segment.text)
      .join(" ");
  }
  const unit = buildTeachingUnit(
    sceneId,
    { groupIndex: progress.group_index, wordIndex: progress.word_index },
    progress.stage,
  );
  return unit?.agent_script.map((segment) => segment.text).join(" ") ?? "";
}

export function nextUnitFor(progress: SceneProgressRecord) {
  if (progress.stage === "scene_priming") {
    return buildScenePrimingUnit(progress.scene_id);
  }
  return buildTeachingUnit(
    progress.scene_id,
    { groupIndex: progress.group_index, wordIndex: progress.word_index },
    progress.stage,
  );
}

export function stateAfter(
  progress: SceneProgressRecord,
  evidence: readonly MasteryEvidence[],
  advance?: {
    word_complete: boolean;
    group_complete: boolean;
    scene_complete: boolean;
    struggling_word: string | null;
    next_unit: unknown;
  },
): TurnResult {
  return {
    kind: "state",
    evidence_recorded: false,
    stage: progress.stage,
    group_index: progress.group_index,
    word_index: progress.word_index,
    current_word: progress.current_word,
    lit_words: litWordsFromEvidence(evidence),
    struggling_words: strugglingWordsFromEvidence(evidence),
    word_complete: advance?.word_complete ?? false,
    group_complete: advance?.group_complete ?? false,
    scene_complete: advance?.scene_complete ?? false,
    struggling_word: advance?.struggling_word ?? null,
    next_unit: (advance?.next_unit ?? nextUnitFor(progress)) as TurnResult["next_unit"],
  };
}

export async function appendToolEvents(
  db: Db,
  sessionId: string,
  entries: { name: string; args: Record<string, unknown>; payload: unknown }[],
  status: "teaching" | "group_complete" | "summary",
  at: number,
): Promise<void> {
  const drafts = entries.flatMap((entry) => [
    { type: "tool_call" as const, at, name: entry.name, arguments: entry.args },
    { type: "tool_result" as const, at, name: entry.name, ok: true, payload: entry.payload },
  ]);
  await appendSessionEvents(db, sessionId, [
    ...drafts,
    { type: "status" as const, at, state: status },
  ]);
}

/** The resume point plus the session's evidence-derived word sets (AC-24). */
export async function sessionProgress(db: Db, sessionId: string) {
  const session = await findSession(db, sessionId);
  if (!session) return null;
  const progress = await findSceneProgress(db, session.learner_id, session.scene_id);
  if (!progress) return null;
  const evidence = await listEvidenceBySession(db, sessionId);
  return {
    session_id: sessionId,
    learner_id: session.learner_id,
    scene_id: session.scene_id,
    progress: {
      group_index: progress.group_index,
      word_index: progress.word_index,
      stage: progress.stage,
      current_word: progress.current_word,
    },
    lit_words: litWordsFromEvidence(evidence),
    struggling_words: strugglingWordsFromEvidence(evidence),
  };
}

/** Exported for the route's create response and tests. */
export function progressPoint(progress: SceneProgressRecord) {
  return {
    group_index: progress.group_index,
    word_index: progress.word_index,
    stage: progress.stage as TeachingStage,
    current_word: progress.current_word,
  };
}
