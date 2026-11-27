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
