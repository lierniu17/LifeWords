// Route seam — server-side resume (AC-24).
//
// The client's local mirror kept the UI honest while there was no read route.
// Now the server is the authority: a group start resets the stored position,
// and a returning learner gets that boundary in the create response.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DbHandle } from "../src/db/client.ts";
import { truncateAll } from "../src/repositories/test-support-repository.ts";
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

describe("GET /api/sessions/{id}/progress", () => {
  it("returns the current word and supports a group-start reset", async () => {
    const app = h.appWith();
    const sessionId = await h.startLesson(app);
    await h.tap(app, sessionId, "谁");
    await h.tap(app, sessionId, "谁");
    await h.tap(app, sessionId, "谁");
    await h.tap(app, sessionId, "谁");

    const before = await h.progress(app, sessionId);
    expect(before.progress).toMatchObject({
      group_index: 1,
      word_index: 1,
      current_word: "妈",
      stage: "icon_guided",
    });
    expect(before.lit_words).toContain("谁");

    const reset = await h.turn(app, sessionId, {
      mode: "start",
      group_index: 1,
      word_index: 0,
    });
    expect(reset).toMatchObject({ current_word: "谁", stage: "icon_guided", word_index: 0 });

    const after = await h.progress(app, sessionId);
    expect(after.progress).toMatchObject({
      group_index: 1,
      word_index: 0,
      current_word: "谁",
      stage: "icon_guided",
    });
  });

  it("404s an unknown session", async () => {
    const app = h.appWith();
    const res = await app.request("/api/sessions/nope/progress");
    expect(res.status).toBe(404);
  });
});

describe("create response carries the stored boundary", () => {
  it("a second session for the same learner gets the stored group in its create response", async () => {
    const app = h.appWith();
    const first = await h.createSession(app, "returning-learner");
    await h.turn(
      app,
      first.session_id,
      { mode: "start", group_index: 1, word_index: 0 },
      "returning-learner",
    );
    await h.end(app, first.session_id);

    const second = await h.createSession(app, "returning-learner");
    expect(second.progress).toMatchObject({
      group_index: 1,
      word_index: 0,
      stage: "icon_guided",
      current_word: "谁",
    });
  });
});
