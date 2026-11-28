// Route-contract seam — the structural guarantees of the schema.
//
// AC-29: no table stores audio. AC-26/AC-27: evidence and summaries are
// append-only. Both are asserted against the live test database and the
// repository module surface, not against prose.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DbHandle } from "../src/db/client.ts";
import * as evidenceRepo from "../src/repositories/mastery-evidence-repository.ts";
import * as summaryRepo from "../src/repositories/session-summary-repository.ts";
import { connectTestDb } from "./test-database.ts";

let handle: DbHandle;

beforeAll(() => {
  handle = connectTestDb();
});

afterAll(async () => {
  await handle.close();
});

interface ColumnRow {
  table_name: string;
  column_name: string;
  data_type: string;
}

describe("database schema (AC-29)", () => {
  it("declares every phase-1 domain table", async () => {
    const { rows } = await handle.pool.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'",
    );
    const names = rows.map((row) => row.table_name);
    expect(names).toEqual(
      expect.arrayContaining([
        "learners",
        "sessions",
        "scene_progress",
        "mastery_evidence",
        "session_summaries",
        "rate_limit_counters",
        "telemetry_events",
      ]),
    );
  });

  it("has no bytea column and no audio/blob column anywhere", async () => {
    const { rows } = await handle.pool.query<ColumnRow>(
      "SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'public'",
    );

    const binaryColumns = rows.filter((row) => row.data_type === "bytea");
    expect(binaryColumns).toEqual([]);

    const audioLike = rows.filter((row) => /audio|blob|pcm|wave/i.test(row.column_name));
    expect(audioLike).toEqual([]);

    const audioTables = rows.filter((row) => /audio/i.test(row.table_name));
    expect(audioTables).toEqual([]);
  });
});

describe("append-only repositories (AC-26, AC-27)", () => {
  it("exposes no update or delete for mastery evidence", () => {
    const mutators = Object.keys(evidenceRepo).filter((name) => /update|delete/i.test(name));
    expect(mutators).toEqual([]);
  });

  it("exposes no update or delete for session summaries", () => {
    const mutators = Object.keys(summaryRepo).filter((name) => /update|delete/i.test(name));
    expect(mutators).toEqual([]);
  });
});
