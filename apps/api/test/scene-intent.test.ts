// Route + contract seam for the pre-session voice scene choice (AC-2 / PRD F02).
//
// The stub STT supplies the transcript; the route must match the shared
// vocabulary, retry once on failure, and always return a speakable sentence
// rather than an error page.

import { PHONE_CALL_SCENE_ID, RATE_LIMIT_MESSAGES, RATE_LIMITS } from "@app/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import type { DbHandle } from "../src/db/client.ts";
import { createStubAdapters } from "../src/voice/index.ts";
import { connectTestDb } from "./test-database.ts";

let handle: DbHandle;

beforeAll(() => {
  handle = connectTestDb();
});

afterAll(async () => {
  await handle.close();
});

function appWithVoice(options: Parameters<typeof createStubAdapters>[0]) {
  return createApp({ db: handle.db, version: "test", voice: createStubAdapters(options) });
}

function postIntent(app: ReturnType<typeof createApp>, ip?: string) {
  return app.request("/api/scene-intent", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(ip ? { "x-forwarded-for": ip } : {}),
    },
    body: JSON.stringify({
      learner_id: "scene-intent-learner",
      audio_base64: Buffer.from("audio").toString("base64"),
      mime_type: "audio/webm",
    }),
  });
}

describe("POST /api/scene-intent", () => {
  it("matches 打电话 to the phone-call scene", async () => {
    const app = appWithVoice({ transcript: "打电话", confidence: 0.95 });
    const res = await postIntent(app);

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      matched: true,
      scene_id: PHONE_CALL_SCENE_ID,
      transcript: "打电话",
      message: null,
    });
  });

  it("returns a tap-the-card sentence when nothing matched", async () => {
    const app = appWithVoice({ transcript: "猫", confidence: 0.95 });
    const res = await postIntent(app);

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      matched: false,
      scene_id: null,
      message: "没听清，点一下卡片也行。",
    });
  });

  it("degrades to a friendly message when STT stays unavailable", async () => {
    const app = appWithVoice({ failure: "always" });
    const res = await postIntent(app);

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      matched: false,
      scene_id: null,
      message: "语音暂时用不了，先点一下卡片。",
    });
  });

  it("refuses the attempt past the daily IP allowance with a spoken sentence", async () => {
    const app = appWithVoice({ transcript: "打电话", confidence: 0.95 });
    // Unique IP: counters persist in the shared test database for this run.
    const ip = "203.0.113.208";

    for (let attempt = 1; attempt <= RATE_LIMITS.ipSceneIntentPerDay; attempt += 1) {
      const allowed = await postIntent(app, ip);
      expect(allowed.status, `attempt ${attempt}`).toBe(200);
    }

    const denied = await postIntent(app, ip);
    expect(denied.status).toBe(429);
    expect(await denied.json()).toMatchObject({
      dimension: "ip_scene_intent",
      error: RATE_LIMIT_MESSAGES.ip_scene_intent,
      voice_text: RATE_LIMIT_MESSAGES.ip_scene_intent,
    });
  });
});
