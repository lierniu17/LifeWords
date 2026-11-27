// GET /api/health at the route-and-contract seam: status codes, body, version
// and the published OpenAPI entry. ADR 0004's post-release check depends on
// exactly this shape.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import type { Db, DbHandle } from "../src/db/client.ts";
import { connectTestDb } from "./test-database.ts";

let handle: DbHandle;

beforeAll(() => {
  handle = connectTestDb();
});

afterAll(async () => {
  await handle.close();
});

function brokenDb(): Db {
  return {
    execute: () => Promise.reject(new Error("simulated PostgreSQL outage")),
  } as unknown as Db;
}

describe("GET /api/health", () => {
  it("answers 200 with ok + db ok and the running version when PostgreSQL responds", async () => {
    const app = createApp({ db: handle.db, version: "1.2.3" });
    const res = await app.request("/api/health");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, db: "ok", version: "1.2.3" });
  });

  it("answers 503 with db error and the version when PostgreSQL fails", async () => {
    const app = createApp({ db: brokenDb(), version: "1.2.3" });
    const res = await app.request("/api/health");

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, db: "error", version: "1.2.3" });
  });

  it("is documented in the OpenAPI contract with both outcomes and the version field", async () => {
    const app = createApp({ db: handle.db, version: "1.2.3" });
    const doc = (await (await app.request("/openapi.json")).json()) as {
      paths: Record<string, Record<string, { responses: Record<string, unknown> }>>;
      components: { schemas: Record<string, { properties?: Record<string, unknown> }> };
    };

    expect(Object.keys(doc.paths["/api/health"].get.responses)).toEqual(
      expect.arrayContaining(["200", "503"]),
    );
    expect(doc.components.schemas.Health.properties).toHaveProperty("version");
  });
});
