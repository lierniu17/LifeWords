// Repository layer — the durable SSE event log.
//
// The sequence is allocated by an atomic UPDATE on `sessions.last_event_seq`
// inside the same transaction as the insert. Two concurrent appends can never
// receive the same id, and a reconnect can ask for "everything after N"
// without scanning or sorting the whole log.

import type { AgentEvent } from "@app/shared";
import { and, asc, eq, gt, sql } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { sessionEvents, sessions } from "../db/schema.ts";

/** An event as the caller builds it; the repository assigns `id`. */
export type AgentEventDraft = AgentEvent extends infer T
  ? T extends { id: string }
    ? Omit<T, "id">
    : never
  : never;

export interface StoredEvent {
  seq: number;
  event: AgentEvent;
}

/**
 * Append one event and return it with its assigned id.
 *
 * `id` is the decimal sequence scoped to the session, which is exactly what an
 * SSE client receives in the `id:` field and echoes in `Last-Event-ID`.
 */
export async function appendEvent(
  db: Db,
  sessionId: string,
  draft: AgentEventDraft,
): Promise<AgentEvent> {
  return db.transaction(async (tx) => {
    const [allocated] = await tx
      .update(sessions)
      .set({ lastEventSeq: sql`${sessions.lastEventSeq} + 1` })
      .where(eq(sessions.sessionId, sessionId))
      .returning({ seq: sessions.lastEventSeq });
    if (!allocated) throw new Error(`session not found: ${sessionId}`);

    const seq = allocated.seq;
    const event = { ...draft, id: String(seq) } as AgentEvent;
    await tx.insert(sessionEvents).values({
      sessionId,
      seq,
      type: event.type,
      event,
      at: new Date(event.at),
    });
    return event;
  });
}

export async function listEventsAfter(
  db: Db,
  sessionId: string,
  afterSeq: number,
  limit = 1000,
): Promise<StoredEvent[]> {
  const rows = await db
    .select()
    .from(sessionEvents)
    .where(and(eq(sessionEvents.sessionId, sessionId), gt(sessionEvents.seq, afterSeq)))
    .orderBy(asc(sessionEvents.seq))
    .limit(limit);
  return rows.map((row) => ({ seq: row.seq, event: row.event }));
}
