// Route + service seam for the scene-priming familiarity probe.
//
// The probe is not a teaching judgement: familiar/unfamiliar only chooses
// whether the client appends one reassurance sentence. These tests pin the
// phrase-table outcomes, the default-to-unfamiliar rule and the "no evidence,
// no summary" side-effect guarantee.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import type { DbHandle } from "../src/db/client.ts";
import { listEvidenceBySession } from "../src/repositories/mastery-evidence-repository.ts";
import { findSummary } from "../src/repositories/session-summary-repository.ts";
import { truncateAll } from "../src/repositories/test-support-repository.ts";
import { createStubAdapters } from "../src/voice/index.ts";
import { makeTurnHelpers } from "./session-turn-helpers.ts";
import { connectTestDb } from "./test-database.ts";

let handle: DbHandle;
let h: ReturnType<typeof makeTurnHelpers>;

beforeAll(() => {
  handle = connectTestDb();
  h = makeTurnHelpers(handle.db);
});

afterAll(async () => {
  await handle.close();
});

beforeEach(async () => {
  await truncateAll(handle.db);
});

function appWith(transcript?: string, failure?: "once" | "always") {
  return createApp({
    db: handle.db,
    version: "test",
    voice: createStubAdapters({ transcript, failure }),
  });
}

function postProbe(
  app: ReturnType<typeof createApp>,
  sessionId: string,
  learnerId = "turn-learner",
) {
  return app.request("/api/priming-intent", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      learner_id: learnerId,
      session_id: sessionId,
      audio_base64: Buffer.from("audio").toString("base64"),
      mime_type: "audio/webm",
    }),
  });
}

describe("POST /api/priming-intent", () => {
  it("classifies a familiar answer without writing evidence or a summary", async () => {
    const app = appWith("会");
    const created = await h.createSession(app);

    const res = await postProbe(app, created.session_id);

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      familiar: true,
      transcript: "会",
      reason: "familiar",
    });
    expect(await listEvidenceBySession(handle.db, created.session_id)).toHaveLength(0);
    expect(await findSummary(handle.db, created.session_id)).toBeNull();
  });

  it("classifies 不会 as unfamiliar, never as familiar '会'", async () => {
    const app = appWith("不会");
    const created = await h.createSession(app);

    const res = await postProbe(app, created.session_id);

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      familiar: false,
      transcript: "不会",
      reason: "unfamiliar",
    });
  });

  it("defaults an empty transcript to unfamiliar/unclear", async () => {
    const app = appWith("");
    const created = await h.createSession(app);

    const res = await postProbe(app, created.session_id);

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      familiar: false,
      transcript: "",
      reason: "unclear",
    });
  });

  it("defaults an STT outage to unfamiliar instead of failing the screen", async () => {
    const app = appWith(undefined, "always");
    const created = await h.createSession(app);

    const res = await postProbe(app, created.session_id);

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      familiar: false,
      reason: "unavailable",
    });
  });

  it("refuses a learner who does not own the session", async () => {
    const app = appWith("会");
    const created = await h.createSession(app);

    const res = await postProbe(app, created.session_id, "someone-else");

    expect(res.status).toBe(403);
  });

  it("refuses once the session has left scene_priming", async () => {
    const app = appWith("会");
    const sessionId = await h.startLesson(app);

    const res = await postProbe(app, sessionId);

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "现在不在场景铺垫阶段" });
  });
});
