// Repository layer — learners are anonymous partition keys, nothing more.
//
// `ensureLearner` is an upsert so the first request from a device creates the
// row and every later request only refreshes `last_seen_at`. The Bridge never
// checks that the id belongs to anyone (AC-1); it is not an identity claim.

import { eq } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { learners } from "../db/schema.ts";

export interface LearnerRecord {
  learner_id: string;
  created_at: number;
  last_seen_at: number;
}

export async function ensureLearner(db: Db, learnerId: string, now = new Date()): Promise<void> {
  await db
    .insert(learners)
    .values({ learnerId, createdAt: now, lastSeenAt: now })
    .onConflictDoUpdate({
      target: learners.learnerId,
      set: { lastSeenAt: now },
    });
}

export async function findLearner(db: Db, learnerId: string): Promise<LearnerRecord | null> {
  const [row] = await db.select().from(learners).where(eq(learners.learnerId, learnerId)).limit(1);
  if (!row) return null;
  return {
    learner_id: row.learnerId,
    created_at: row.createdAt.getTime(),
    last_seen_at: row.lastSeenAt.getTime(),
  };
}
