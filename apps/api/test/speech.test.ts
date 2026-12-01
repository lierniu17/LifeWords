// Route seam for scripted-line speech.
//
// The browser asks the Bridge to voice a line so every line in a session uses
// the same provider voice. Stub mode answers 204 (no playable audio exists), so
// the browser keeps its speechSynthesis + timer path and E2E is unaffected.

import type { TtsAdapter, TtsRequest, TtsResult } from "@app/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import type { DbHandle } from "../src/db/client.ts";
import { truncateAll } from "../src/repositories/test-support-repository.ts";
import { createStubAdapters, TtsUnavailableError } from "../src/voice/index.ts";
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

const MP3 = new Uint8Array([0x49, 0x44, 0x33, 0x04]);

class FakeTts implements TtsAdapter {
  readonly transport = "backend_proxy" as const;
  requests: TtsRequest[] = [];
  constructor(private readonly fail = false) {}
  async synthesize(request: TtsRequest): Promise<TtsResult> {
    this.requests.push(request);
    if (this.fail) throw new TtsUnavailableError();
    return { audio: { data: MP3, encoding: "mp3" }, format: "mp3", cached: false };
  }
}

function realApp(tts: TtsAdapter) {
  return createApp({
    db: handle.db,
    version: "test",
    voice: { ...createStubAdapters(), tts, stubbed: false },
  });
}

async function postSpeech(
  app: ReturnType<typeof createApp>,
  body: Record<string, unknown>,
): Promise<Response> {
  return app.request("/api/speech", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/speech", () => {
  it("returns the provider's mp3 bytes for a line in the learner's session", async () => {
    const sessionId = (await h.createSession(createApp({ db: handle.db, version: "test" })))
      .session_id;
    const tts = new FakeTts();

    const res = await postSpeech(realApp(tts), {
      learner_id: "turn-learner",
      session_id: sessionId,
      text: "看左下角绿色的按钮",
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("audio/mpeg");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(MP3);
    expect(tts.requests).toEqual([{ text: "看左下角绿色的按钮" }]);
  });

  it("answers 204 in stub mode so the browser keeps its own speech", async () => {
    const sessionId = (await h.createSession(createApp({ db: handle.db, version: "test" })))
      .session_id;
    const app = createApp({ db: handle.db, version: "test", voice: createStubAdapters() });

    const res = await postSpeech(app, {
      learner_id: "turn-learner",
      session_id: sessionId,
      text: "很好",
    });

    expect(res.status).toBe(204);
  });

  it("answers 503 when live synthesis fails", async () => {
    const sessionId = (await h.createSession(createApp({ db: handle.db, version: "test" })))
      .session_id;

    const res = await postSpeech(realApp(new FakeTts(true)), {
      learner_id: "turn-learner",
      session_id: sessionId,
      text: "很好",
    });

    expect(res.status).toBe(503);
  });

  it("refuses a session that belongs to someone else, without synthesising", async () => {
    const sessionId = (await h.createSession(createApp({ db: handle.db, version: "test" })))
      .session_id;
    const tts = new FakeTts();

    const res = await postSpeech(realApp(tts), {
      learner_id: "someone-else",
      session_id: sessionId,
      text: "很好",
    });

    expect(res.status).toBe(403);
    expect(tts.requests).toHaveLength(0);
  });

  it("returns 404 for an unknown session", async () => {
    const res = await postSpeech(realApp(new FakeTts()), {
      learner_id: "turn-learner",
      session_id: "00000000-0000-0000-0000-000000000000",
      text: "很好",
    });

    expect(res.status).toBe(404);
  });

  it("rejects empty and overlong text", async () => {
    const sessionId = (await h.createSession(createApp({ db: handle.db, version: "test" })))
      .session_id;
    const app = realApp(new FakeTts());
    const base = { learner_id: "turn-learner", session_id: sessionId };

    expect((await postSpeech(app, { ...base, text: "  " })).status).toBe(400);
    expect((await postSpeech(app, { ...base, text: "好".repeat(201) })).status).toBe(400);
  });
});
