// Route + service seam for the voice-command listener.
//
// The command is a pure classification over the stub transcript. It must never
// write evidence or a summary, even though it may run while the session is
// still active (brake) or already ended (summary replay).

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

function postCommand(
  app: ReturnType<typeof createApp>,
  sessionId: string,
  context: "session" | "summary" | "recap" = "session",
  learnerId = "turn-learner",
) {
  return app.request("/api/voice-command", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      learner_id: learnerId,
      session_id: sessionId,
      context,
      audio_base64: Buffer.from("audio").toString("base64"),
      mime_type: "audio/webm",
    }),
  });
}

describe("POST /api/voice-command", () => {
  it.each([
    ["等一下", "wait"],
    ["我看看", "wait"],
    ["累了", "fatigue"],
    ["再听一遍", "replay"],
    ["接", "none"],
  ])("classifies %s as %s", async (transcript, command) => {
    const app = appWith(transcript);
    const created = await h.createSession(app);
    const res = await postCommand(app, created.session_id);

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ command, transcript });
  });

  it("ignores an STT outage instead of returning an error", async () => {
    const app = appWith(undefined, "always");
    const created = await h.createSession(app);
    const res = await postCommand(app, created.session_id);

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ command: "none", transcript: "" });
  });

  it("refuses a learner who does not own the session", async () => {
    const app = appWith("等一下");
    const created = await h.createSession(app);
    const res = await postCommand(app, created.session_id, "session", "someone-else");

    expect(res.status).toBe(403);
  });

  it("writes no evidence and no summary", async () => {
    const app = appWith("累了");
    const created = await h.createSession(app);
    await postCommand(app, created.session_id);

    expect(await listEvidenceBySession(handle.db, created.session_id)).toHaveLength(0);
    expect(await findSummary(handle.db, created.session_id)).toBeNull();
  });
});
