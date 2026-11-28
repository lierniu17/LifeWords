// Shared route helpers for the turn/progress tests. Not a test file (the Vitest
// include only picks up *.test.ts), so both test files can share the setup.

import { PHONE_CALL_SCENE_ID } from "@app/shared";
import { expect } from "vitest";
import type { z } from "zod";
import { createApp } from "../src/app.ts";
import type { Db } from "../src/db/client.ts";
import type {
  SessionProgressResponseSchema,
  SessionTurnResultSchema,
} from "../src/schemas/turns.ts";
import { createStubAdapters } from "../src/voice/index.ts";

export type TurnBody = z.infer<typeof SessionTurnResultSchema>;
export type ProgressBody = z.infer<typeof SessionProgressResponseSchema>;

export function makeTurnHelpers(db: Db) {
  function appWith(transcript = "接", confidence = 0.95, failure?: "once" | "always") {
    return createApp({
      db,
      version: "test",
      voice: createStubAdapters({ transcript, confidence, failure }),
    });
  }

  async function createSession(
    app: ReturnType<typeof createApp>,
    learnerId = "turn-learner",
  ): Promise<{ session_id: string; progress: ProgressBody["progress"] }> {
    const res = await app.request("/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.50" },
      body: JSON.stringify({ learner_id: learnerId, scene_id: PHONE_CALL_SCENE_ID }),
    });
    expect(res.status).toBe(201);
    return (await res.json()) as { session_id: string; progress: ProgressBody["progress"] };
  }

  async function turn(
    app: ReturnType<typeof createApp>,
    sessionId: string,
    body: Record<string, unknown>,
    learnerId = "turn-learner",
  ): Promise<TurnBody> {
    const res = await app.request(`/api/sessions/${sessionId}/turn`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ learner_id: learnerId, ...body }),
    });
    expect(res.status).toBe(200);
    return (await res.json()) as TurnBody;
  }

  async function progress(
    app: ReturnType<typeof createApp>,
    sessionId: string,
  ): Promise<ProgressBody> {
    const res = await app.request(`/api/sessions/${sessionId}/progress`);
    expect(res.status).toBe(200);
    return (await res.json()) as ProgressBody;
  }

  async function end(
    app: ReturnType<typeof createApp>,
    sessionId: string,
    reason = "completed",
  ): Promise<void> {
    const res = await app.request(`/api/sessions/${sessionId}/end`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ reason }),
    });
    expect(res.status).toBe(200);
  }

  async function startLesson(
    app: ReturnType<typeof createApp>,
    learnerId = "turn-learner",
  ): Promise<string> {
    const created = await createSession(app, learnerId);
    await turn(
      app,
      created.session_id,
      { mode: "start", group_index: 1, word_index: 0 },
      learnerId,
    );
    await turn(app, created.session_id, { mode: "repeat_end", learner_confirmed: true }, learnerId);
    return created.session_id;
  }

  async function tap(
    app: ReturnType<typeof createApp>,
    sessionId: string,
    word: string,
    fallbackLevel: 0 | 1 | 2 | 3 = 0,
    latency = 120,
    learnerId = "turn-learner",
  ): Promise<TurnBody> {
    return turn(
      app,
      sessionId,
      {
        mode: "tap",
        context: "verify",
        selected_word: word,
        response_latency_ms: latency,
        fallback_level: fallbackLevel,
      },
      learnerId,
    );
  }

  return { appWith, createSession, turn, progress, end, startLesson, tap };
}
