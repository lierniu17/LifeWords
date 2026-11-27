// Throwaway PostgreSQL database for one booted stack.
//
// Each stack gets its own database, deleted on teardown. Without this, every
// spec's POST /api/test/reset would truncate the database `pnpm dev` uses, and
// two worktrees running at once would see each other's rows.
//
// The template's file-backed D1 state is gone (ADR 0001); this is its
// PostgreSQL replacement.

import { Client } from "pg";

const DEFAULT_DATABASE_URL = "postgres://lifewords:lifewords@127.0.0.1:5432/lifewords";

export interface EphemeralDatabase {
  readonly name: string;
  readonly url: string;
  /** Terminate lingering sessions and drop the database. Idempotent. */
  drop(): Promise<void>;
}

function baseUrl(): URL {
  return new URL(process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL);
}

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
 * Refuse a database that is not an obvious throwaway. E2E specs truncate every
 * table, so pointing them at the configured development database must fail
 * loudly instead of erasing the developer's data.
 */
export function assertThrowawayDatabase(name: string, configuredUrl: string): void {
  const configuredName = new URL(configuredUrl).pathname.replace(/^\//, "");
  if (name === configuredName) {
    throw new Error(
      `bootStack: refusing to use database "${name}" — it is the configured database, ` +
        "and E2E specs truncate every table.",
    );
  }
  if (!name.startsWith("lifewords_e2e_")) {
    throw new Error(`bootStack: "${name}" is not a lifewords_e2e_* database`);
  }
}

export async function makeEphemeralDatabase(slot: number): Promise<EphemeralDatabase> {
  const name = `lifewords_e2e_${slot}_${Date.now()}`;
  const configuredUrl = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL;
  assertThrowawayDatabase(name, configuredUrl);

  const admin = new Client({ connectionString: adminUrl() });
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
  } finally {
    await admin.end();
  }

  let dropped = false;
  return {
    name,
    url: urlFor(name),
    drop: async () => {
      if (dropped) return;
      dropped = true;
      const client = new Client({ connectionString: adminUrl() });
      await client.connect();
      try {
        await client.query(
          "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
          [name],
        );
        await client.query(`DROP DATABASE IF EXISTS "${name}"`);
      } finally {
        await client.end();
      }
    },
  };
}
