// Repository layer — session summaries.
//
// APPEND-ONLY, like evidence. `insertSummary` is idempotent for one session
// (ON CONFLICT DO NOTHING) so a repeated end request returns the summary that
// was already written instead of rewriting history.

import type { EmotionalSignal, SessionSummary, UserChoiceKind } from "@app/shared";
import { eq } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { sessionSummaries } from "../db/schema.ts";

export interface AppendSummaryInput extends SessionSummary {
  learner_id: string;
}

export async function insertSummary(db: Db, input: AppendSummaryInput): Promise<SessionSummary> {
  await db
    .insert(sessionSummaries)
    .values({
      sessionId: input.session_id,
      learnerId: input.learner_id,
      date: new Date(input.date),
      visitedScenes: input.visited_scenes,
      strugglingWords: input.struggling_words,
      fallbackCount: input.fallback_count,
      userChoice: input.user_choice,
      emotionalSignal: input.emotional_signal,
      wordsMastered: input.words_mastered,
    })
    .onConflictDoNothing();

  const stored = await findSummary(db, input.session_id);
  if (!stored) throw new Error("session summary insert returned no row");
  return stored;
}

export async function findSummary(db: Db, sessionId: string): Promise<SessionSummary | null> {
  const [row] = await db
    .select()
    .from(sessionSummaries)
    .where(eq(sessionSummaries.sessionId, sessionId))
    .limit(1);
  return row ? toSummary(row) : null;
}

function toSummary(row: typeof sessionSummaries.$inferSelect): SessionSummary {
  return {
    session_id: row.sessionId,
    date: row.date.getTime(),
    visited_scenes: row.visitedScenes,
    struggling_words: row.strugglingWords,
    fallback_count: row.fallbackCount,
    user_choice: row.userChoice as UserChoiceKind,
    emotional_signal: row.emotionalSignal as EmotionalSignal,
    words_mastered: row.wordsMastered,
  };
}
