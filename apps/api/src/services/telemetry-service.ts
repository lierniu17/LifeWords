// Service layer — the phase-1 telemetry vocabulary.
//
// The event names are the query keys for the phase-1 metrics:
//   session_started / session_ended  -> completion rate
//   fallback_level                   -> rung distribution
//   first_token_latency              -> time-to-first-audio
//   stt_confidence                   -> confidence distribution
//   tool_call_failed                 -> tool failure rate
//
// Writes are best-effort: telemetry must never break a learner's session, so
// every helper swallows and logs its own failure.

import { bandFromConfidence } from "@app/shared";
import type { Db } from "../db/client.ts";
import { appendTelemetry } from "../repositories/telemetry-repository.ts";

async function safeWrite(db: Db, input: Parameters<typeof appendTelemetry>[1]): Promise<void> {
  try {
    await appendTelemetry(db, input);
  } catch (err) {
    console.error(
      JSON.stringify({
        event: "telemetry.write_failed",
        telemetry_event: input.event,
        message: err instanceof Error ? err.message : String(err),
      }),
    );
  }
}

export async function recordSessionStarted(
  db: Db,
  input: { sessionId: string; learnerId: string; sceneId: string },
): Promise<void> {
  await safeWrite(db, {
    event: "session_started",
    sessionId: input.sessionId,
    learnerId: input.learnerId,
    payload: { scene_id: input.sceneId },
  });
}

export async function recordSessionEnded(
  db: Db,
  input: {
    sessionId: string;
    learnerId: string;
    reason: string;
    durationMs: number;
    completed: boolean;
    fallbackCount: number;
  },
): Promise<void> {
  await safeWrite(db, {
    event: "session_ended",
    sessionId: input.sessionId,
    learnerId: input.learnerId,
    value: input.durationMs,
    payload: {
      reason: input.reason,
      completed: input.completed,
      fallback_count: input.fallbackCount,
    },
  });
}

export async function recordFallbackLevel(
  db: Db,
  input: { sessionId: string; learnerId: string; level: number; word: string; stage: string },
): Promise<void> {
  await safeWrite(db, {
    event: "fallback_level",
    sessionId: input.sessionId,
    learnerId: input.learnerId,
    value: input.level,
    payload: { word: input.word, stage: input.stage },
  });
}

export async function recordFirstTokenLatency(
  db: Db,
  input: { sessionId: string; learnerId: string; latencyMs: number },
): Promise<void> {
  await safeWrite(db, {
    event: "first_token_latency",
    sessionId: input.sessionId,
    learnerId: input.learnerId,
    value: input.latencyMs,
  });
}

export async function recordSttConfidence(
  db: Db,
  input: { sessionId: string; learnerId: string; confidence: number; transcript: string },
): Promise<void> {
  await safeWrite(db, {
    event: "stt_confidence",
    sessionId: input.sessionId,
    learnerId: input.learnerId,
    value: input.confidence,
    payload: { band: bandFromConfidence(input.confidence), transcript: input.transcript },
  });
}

export async function recordToolCallFailure(
  db: Db,
  input: { tool: string; code: string; message: string; learnerId?: string },
): Promise<void> {
  await safeWrite(db, {
    event: "tool_call_failed",
    learnerId: input.learnerId ?? null,
    payload: { tool: input.tool, code: input.code, message: input.message },
  });
}
