// Repository layer — telemetry events.
//
// Append-only by nature. One row per observation; the event name is the
// grouping key used by the phase-1 metrics (completion rate, fallback
// distribution, first-token latency, STT confidence, tool failure rate).

import type { Db } from "../db/client.ts";
import { telemetryEvents } from "../db/schema.ts";

export interface AppendTelemetryInput {
  event: string;
  sessionId?: string | null;
  learnerId?: string | null;
  value?: number | null;
  payload?: Record<string, unknown>;
  recordedAt?: Date;
}

export async function appendTelemetry(db: Db, input: AppendTelemetryInput): Promise<void> {
  await db.insert(telemetryEvents).values({
    event: input.event,
    sessionId: input.sessionId ?? null,
    learnerId: input.learnerId ?? null,
    value: input.value ?? null,
    payload: input.payload ?? {},
    recordedAt: input.recordedAt ?? new Date(),
  });
}
