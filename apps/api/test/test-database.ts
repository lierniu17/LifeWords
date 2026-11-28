// Throwaway PostgreSQL database for the test suite.
//
// Every test run creates its own database, applies the real migrations, and
// drops it on teardown. Two reasons this is not a shared fixed-name database:
//
//   1. `POST /api/test/reset` truncates every table, so tests must never point
//      at the database `pnpm dev` uses.
//   2. Two worktrees (or two agents) can run tests at once without seeing each
//      other's rows.
//
// The URL is shared with test files through process.env AND a small file. The
// file is the fallback that makes this work regardless of whether Vitest's
// worker inherits env mutations made by globalSetup.

import { readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { createDb, type DbHandle } from "../src/db/client.ts";

const DEFAULT_DATABASE_URL = "postgres://lifewords:lifewords@127.0.0.1:5432/lifewords";

const URL_FILE = fileURLToPath(new URL("../.test-database-url", import.meta.url));
const NAME_FILE = fileURLToPath(new URL("../.test-database-name", import.meta.url));
const MIGRATIONS_FOLDER = fileURLToPath(new URL("../migrations", import.meta.url));

export interface TestDatabase {
  name: string;
  url: string;
}

function baseUrl(): URL {
  return new URL(process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL);
}

/** The maintenance connection. PostgreSQL can only create databases from another database. */
function adminUrl(): string {
  const url = baseUrl();
  url.pathname = "/postgres";
  return url.toString();
}

function urlFor(name: string): string {
  const url = baseUrl();
  url.pathname = `/${name}`;
  return url.toString();
}

/**
 * Create a uniquely named database, run migrations/ against it, and return its
 * coordinates. Failure cleans up after itself so a broken migration does not
 * leave a database behind on every attempt.
 */
export async function createTestDatabase(): Promise<TestDatabase> {
  const name = `lifewords_test_${process.pid}_${Date.now()}`;
  const admin = new Client({ connectionString: adminUrl() });
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
  } finally {
    await admin.end();
  }

  const url = urlFor(name);
  const handle = createDb(url);
  try {
    await migrate(handle.db, { migrationsFolder: MIGRATIONS_FOLDER });
  } catch (err) {
    await handle.close();
    await dropTestDatabase(name);
    throw err;
  }
  await handle.close();

  return { name, url };
}

/**
 * Terminate lingering connections first: `DROP DATABASE` refuses while any
 * session is attached, and a crashed test file can leave a pool open.
 */
export async function dropTestDatabase(name: string): Promise<void> {
  const admin = new Client({ connectionString: adminUrl() });
  await admin.connect();
  try {
    await admin.query(
      "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
      [name],
    );
    await admin.query(`DROP DATABASE IF EXISTS "${name}"`);
  } finally {
    await admin.end();
  }
}

export function persistTestDatabase(testDb: TestDatabase): void {
  process.env.TEST_DATABASE_URL = testDb.url;
  process.env.TEST_DATABASE_NAME = testDb.name;
  writeFileSync(URL_FILE, testDb.url, "utf8");
  writeFileSync(NAME_FILE, testDb.name, "utf8");
}

export function readPersistedTestDatabase(): TestDatabase | null {
  try {
    return {
      url: process.env.TEST_DATABASE_URL ?? readFileSync(URL_FILE, "utf8").trim(),
      name: process.env.TEST_DATABASE_NAME ?? readFileSync(NAME_FILE, "utf8").trim(),
    };
  } catch {
    return null;
  }
}

export function clearPersistedTestDatabase(): void {
  for (const file of [URL_FILE, NAME_FILE]) {
    try {
      unlinkSync(file);
    } catch {
      // Already gone — teardown must be idempotent.
    }
  }
}

/** The URL every test file connects to. Throws a readable error if setup did not run. */
export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL ?? readPersistedTestDatabase()?.url;
  if (!url) {
    throw new Error(
      "TEST_DATABASE_URL is missing — did test/global-setup.ts run? " +
        "Run the suite through `pnpm --filter @app/api test`.",
    );
  }
  return url;
}

/** Open a pool for one test file; close it in afterAll. */
export function connectTestDb(): DbHandle {
  return createDb(testDatabaseUrl());
}
