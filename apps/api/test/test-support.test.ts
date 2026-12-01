// The test-support guard, tested at the route-and-contract seam.
//
// POST /api/test/reset truncates every table. It must be reachable in the E2E
// stack and unreachable everywhere else. The second test also proves the
// migration pipeline works end-to-end: a real row goes in through Drizzle,
// the reset route empties it, and the table is still queryable afterwards.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import type { DbHandle } from "../src/db/client.ts";
import { serviceMeta } from "../src/db/schema.ts";
import { createRealAdapters } from "../src/voice/index.ts";
import { makeTurnHelpers } from "./session-turn-helpers.ts";
import { connectTestDb } from "./test-database.ts";

let handle: DbHandle;

beforeAll(() => {
  handle = connectTestDb();
});

afterAll(async () => {
  await handle.close();
});

describe("POST /api/test/reset", () => {
  it("is reachable and truncates every table when e2eSupport is on", async () => {
    const app = createApp({ db: handle.db, version: "test", e2eSupport: true });

    await handle.db.insert(serviceMeta).values({ key: "fixture", value: "present" });
    expect(await handle.db.select().from(serviceMeta)).toHaveLength(1);

    const res = await app.request("/api/test/reset", { method: "POST" });

    expect(res.status).toBe(204);
    expect(await handle.db.select().from(serviceMeta)).toHaveLength(0);
  });

  it("404s with the uniform error body when e2eSupport is off", async () => {
    const app = createApp({ db: handle.db, version: "test" });

    const res = await app.request("/api/test/reset", { method: "POST" });

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "未找到该接口" });
  });
});

describe("POST /api/test/voice", () => {
  it("steers the same scripted adapters the real turn route uses", async () => {
    const h = makeTurnHelpers(handle.db);
    const app = createApp({ db: handle.db, version: "test", e2eSupport: true });

    const res = await app.request("/api/test/voice", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ stt: { transcript: "等一下", confidence: 0.95 } }),
    });
    expect(res.status).toBe(200);

    await app.request("/api/test/reset", { method: "POST" });
    const created = await h.createSession(app);
    await h.turn(app, created.session_id, { mode: "start", group_index: 1, word_index: 0 });
    const repeat = await h.turn(app, created.session_id, {
      mode: "voice",
      context: "repeat",
      audio_base64: Buffer.from("audio").toString("base64"),
      mime_type: "audio/webm",
    });

    expect(repeat).toMatchObject({ kind: "wait", stage: "icon_guided" });
  });

  it("refuses to pretend it configured a real adapter stack", async () => {
    const app = createApp({
      db: handle.db,
      version: "test",
      e2eSupport: true,
      voice: createRealAdapters({ accessKeyId: "x", accessKeySecret: "x", appKey: "x" }),
    });

    const res = await app.request("/api/test/voice", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ stt: { confidence: 0.2 } }),
    });

    expect(res.status).toBe(409);
  });
});
