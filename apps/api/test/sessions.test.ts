// Route + contract seam — session establishment and end (AC-1, AC-27, AC-28).

import { PHONE_CALL_SCENE_ID } from "@app/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import type { DbHandle } from "../src/db/client.ts";
import { truncateAll } from "../src/repositories/test-support-repository.ts";
import { connectTestDb } from "./test-database.ts";

let handle: DbHandle;

beforeAll(() => {
  handle = connectTestDb();
});

afterAll(async () => {
  await handle.close();
});

beforeEach(async () => {
  await truncateAll(handle.db);
});

function app() {
  return createApp({ db: handle.db, version: "test" });
}

async function createSession(learnerId = "route-learner", ip = "203.0.113.5") {
  return app().request("/api/sessions", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify({ learner_id: learnerId, scene_id: PHONE_CALL_SCENE_ID }),
  });
}

describe("POST /api/sessions", () => {
  it("creates a session and returns the resume point", async () => {
    const res = await createSession();
    expect(res.status).toBe(201);

    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      learner_id: "route-learner",
      scene_id: PHONE_CALL_SCENE_ID,
      status: "active",
      last_event_id: 3,
    });
    expect(typeof body.session_id).toBe("string");
  });

  it("uses the same learner id as a partition key, not a credential (AC-1)", async () => {
    const first = (await (await createSession("same-device")).json()) as { session_id: string };
    // End the first so the one-concurrent-session limit does not mask the test.
    await app().request(`/api/sessions/${first.session_id}/end`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ reason: "completed" }),
    });

    const second = (await (await createSession("same-device")).json()) as {
      learner_id: string;
      session_id: string;
    };
    expect(second.learner_id).toBe("same-device");
    expect(second.session_id).not.toBe(first.session_id);
  });

  it("returns 429 with a spoken sentence when the learner already has a session", async () => {
    await createSession("busy-learner");
    const res = await createSession("busy-learner");

    expect(res.status).toBe(429);
    const body = (await res.json()) as {
      error: string;
      dimension: string;
      voice_text: string;
    };
    expect(body.error).toBe("你正在学另一个场景，先把那个学完再来。");
    expect(body.voice_text).toBe(body.error);
    expect(body.dimension).toBe("learner_concurrent_sessions");
    expect(body).not.toHaveProperty("code");
  });

  it("404s an unknown scene with the uniform error body", async () => {
    const res = await app().request("/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ learner_id: "x", scene_id: "market" }),
    });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "未知场景：market" });
  });

  it("400s when learner_id is missing", async () => {
    const res = await app().request("/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scene_id: PHONE_CALL_SCENE_ID }),
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toHaveProperty("fields");
  });
});

describe("POST /api/sessions/{id}/end", () => {
  it("returns the append-only summary with an always-empty mastery array", async () => {
    const created = (await (await createSession()).json()) as { session_id: string };

    const res = await app().request(`/api/sessions/${created.session_id}/end`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ reason: "ended_early", explicit_fatigue: true }),
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      session_id: created.session_id,
      visited_scenes: [PHONE_CALL_SCENE_ID],
      words_mastered: [],
      user_choice: "ended_early",
      emotional_signal: "tired",
    });
  });

  it("404s an unknown session", async () => {
    const res = await app().request("/api/sessions/does-not-exist/end", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ reason: "completed" }),
    });
    expect(res.status).toBe(404);
  });
});

describe("OpenAPI contract", () => {
  it("publishes the session endpoints and the SSE event union", async () => {
    const doc = (await (await app().request("/openapi.json")).json()) as {
      paths: Record<string, Record<string, { responses: Record<string, unknown> }>>;
      components: { schemas: Record<string, unknown> };
    };

    expect(doc.paths).toHaveProperty("/api/sessions");
    expect(doc.paths).toHaveProperty("/api/sessions/{sessionId}/events");
    expect(doc.paths).toHaveProperty("/api/sessions/{sessionId}/end");
    expect(doc.components.schemas).toHaveProperty("AgentEvent");
    expect(doc.components.schemas).toHaveProperty("SessionSummary");
    expect(doc.components.schemas).toHaveProperty("CreateSessionInput");
  });

  it("documents the stream as text/event-stream and a done event without next options", async () => {
    const raw = await (await app().request("/openapi.json")).text();
    expect(raw).toContain("text/event-stream");
    expect(raw).toContain("lit_words");
    expect(raw).not.toContain("next_options");
  });
});
