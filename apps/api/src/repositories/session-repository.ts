// Repository layer — session rows.
//
// Concurrency is read from this table rather than trusted to a counter: a
// session that was never ended (tab closed, process restarted) must not block
// the learner forever. "Active" therefore means `ended_at IS NULL` AND started
// within the configured duration cap.

import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { sessions } from "../db/schema.ts";

export type SessionStatus = "active" | "completed" | "ended_early" | "time_limit";

export interface SessionRecord {
  session_id: string;
  learner_id: string;
  scene_id: string;
  status: SessionStatus;
  ip: string | null;
  turn_count: number;
  last_event_seq: number;
  started_at: number;
  ended_at: number | null;
}

export interface CreateSessionInput {
  sessionId: string;
  learnerId: string;
  sceneId: string;
  ip: string | null;
  startedAt?: Date;
}

export async function createSession(db: Db, input: CreateSessionInput): Promise<SessionRecord> {
  const [row] = await db
    .insert(sessions)
    .values({
      sessionId: input.sessionId,
      learnerId: input.learnerId,
      sceneId: input.sceneId,
      ip: input.ip,
      startedAt: input.startedAt ?? new Date(),
    })
    .returning();
  if (!row) throw new Error("session insert returned no row");
  return toRecord(row);
}

export async function findSession(db: Db, sessionId: string): Promise<SessionRecord | null> {
  const [row] = await db.select().from(sessions).where(eq(sessions.sessionId, sessionId)).limit(1);
  return row ? toRecord(row) : null;
}

export async function endSession(
  db: Db,
  sessionId: string,
  status: Exclude<SessionStatus, "active">,
  endedAt = new Date(),
): Promise<void> {
  await db
    .update(sessions)
    .set({ status, endedAt })
    .where(and(eq(sessions.sessionId, sessionId), eq(sessions.status, "active")));
}

export async function incrementTurnCount(db: Db, sessionId: string): Promise<number> {
  const [row] = await db
    .update(sessions)
    .set({ turnCount: sql`${sessions.turnCount} + 1` })
    .where(eq(sessions.sessionId, sessionId))
    .returning({ turnCount: sessions.turnCount });
  return row?.turnCount ?? 0;
}

/** Sessions that still count against concurrency limits. */
export async function countActiveSessions(
  db: Db,
  filter: { learnerId?: string; ip?: string },
  since: Date,
): Promise<number> {
  const conditions = [isNull(sessions.endedAt), gt(sessions.startedAt, since)];
  if (filter.learnerId) conditions.push(eq(sessions.learnerId, filter.learnerId));
  if (filter.ip) conditions.push(eq(sessions.ip, filter.ip));

  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(sessions)
    .where(and(...conditions));
  return row?.count ?? 0;
}

function toRecord(row: typeof sessions.$inferSelect): SessionRecord {
  return {
    session_id: row.sessionId,
    learner_id: row.learnerId,
    scene_id: row.sceneId,
    status: row.status as SessionStatus,
    ip: row.ip,
    turn_count: row.turnCount,
    last_event_seq: row.lastEventSeq,
    started_at: row.startedAt.getTime(),
    ended_at: row.endedAt ? row.endedAt.getTime() : null,
  };
}
