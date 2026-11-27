// The health rule at the service seam — no HTTP, so no status codes here.
// The route test owns the 200/503 mapping.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Db, DbHandle } from "../src/db/client.ts";
import { checkHealth } from "../src/services/health-service.ts";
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

describe("health service", () => {
  it("reports the database as ok and echoes the version when a query succeeds", async () => {
    expect(await checkHealth(handle.db, "0.1.0")).toEqual({
      ok: true,
      db: "ok",
      version: "0.1.0",
    });
  });

  it("reports db error, and logs structured JSON, when a query fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await checkHealth(brokenDb(), "0.1.0")).toEqual({
      ok: false,
      db: "error",
      version: "0.1.0",
    });
    expect(JSON.parse(String(log.mock.calls[0][0]))).toMatchObject({
      event: "health.db_error",
    });

    log.mockRestore();
  });
});
