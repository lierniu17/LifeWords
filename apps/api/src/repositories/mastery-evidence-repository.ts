// Repository layer — mastery evidence.
//
// APPEND-ONLY (spec: "证据表与会话摘要表是追加写"). There is intentionally no
// update or delete export: evidence is the historical record that later
// mastery judgement and SRS depend on. A correction must be a new record, not
// a rewritten one.

import type { FallbackLevelOrNone, MasteryEvidence, TeachingStage } from "@app/shared";
import { and, asc, eq } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { masteryEvidence } from "../db/schema.ts";

export interface AppendEvidenceInput extends MasteryEvidence {
  learner_id: string;
  scene_id: string;
}

export async function appendEvidence(db: Db, input: AppendEvidenceInput): Promise<void> {
  await db.insert(masteryEvidence).values({
    learnerId: input.learner_id,
    sessionId: input.session_id,
    sceneId: input.scene_id,
    stage: input.stage,
    word: input.word,
    correct: input.correct,
    responseLatencyMs: input.response_latency_ms,
    hadFallback: input.had_fallback,
    fallbackLevel: input.fallback_level,
    recordedAt: new Date(input.timestamp),
  });
}

export async function listEvidenceBySession(db: Db, sessionId: string): Promise<MasteryEvidence[]> {
  const rows = await db
    .select()
    .from(masteryEvidence)
    .where(eq(masteryEvidence.sessionId, sessionId))
    .orderBy(asc(masteryEvidence.id));
  return rows.map(toEvidence);
}

/** Attempts used by the unit-exit gate, oldest first. */
export async function listEvidenceForWordStage(
  db: Db,
  learnerId: string,
  word: string,
  stage: TeachingStage,
): Promise<MasteryEvidence[]> {
  const rows = await db
    .select()
    .from(masteryEvidence)
    .where(
      and(
        eq(masteryEvidence.learnerId, learnerId),
        eq(masteryEvidence.word, word),
        eq(masteryEvidence.stage, stage),
      ),
    )
    .orderBy(asc(masteryEvidence.id));
  return rows.map(toEvidence);
}

export async function countEvidenceBySession(db: Db, sessionId: string): Promise<number> {
  const rows = await db
    .select({ id: masteryEvidence.id })
    .from(masteryEvidence)
    .where(eq(masteryEvidence.sessionId, sessionId));
  return rows.length;
}

function toEvidence(row: typeof masteryEvidence.$inferSelect): MasteryEvidence {
  return {
    session_id: row.sessionId,
    stage: row.stage as TeachingStage,
    word: row.word,
    correct: row.correct,
    response_latency_ms: row.responseLatencyMs,
    had_fallback: row.hadFallback,
    fallback_level: row.fallbackLevel as FallbackLevelOrNone,
    timestamp: row.recordedAt.getTime(),
  };
}
