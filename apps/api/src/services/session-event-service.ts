// Service layer — appending and replaying session events.
//
// The repository owns the atomic sequence allocation; this module is the
// service-level entry point the session lifecycle and tests use. It also
// provides the "after this id" semantics that `Last-Event-ID` maps onto.

import type { AgentEvent } from "@app/shared";
import type { Db } from "../db/client.ts";
import {
  type AgentEventDraft,
  appendEvent,
  listEventsAfter,
  type StoredEvent,
} from "../repositories/session-event-repository.ts";

export async function appendSessionEvent(
  db: Db,
  sessionId: string,
  draft: AgentEventDraft,
): Promise<AgentEvent> {
  return appendEvent(db, sessionId, draft);
}

export async function appendSessionEvents(
  db: Db,
  sessionId: string,
  drafts: readonly AgentEventDraft[],
): Promise<AgentEvent[]> {
  const events: AgentEvent[] = [];
  for (const draft of drafts) {
    events.push(await appendEvent(db, sessionId, draft));
  }
  return events;
}

/** Everything strictly after `afterSeq`; 0 replays the whole session. */
export async function eventsAfter(
  db: Db,
  sessionId: string,
  afterSeq: number,
): Promise<StoredEvent[]> {
  return listEventsAfter(db, sessionId, afterSeq);
}
