// The PostgreSQL connection — Node.js + pg, not D1 (ADR 0001).
//
// Every caller gets a typed drizzle client plus the pool that owns it, because
// a process that creates a pool must also be able to close it. Without the
// explicit close, `tsx watch` restarts and test files leak connections until
// PostgreSQL refuses new ones.
//
// `Db` is the injected dependency the rest of the app sees. Routes, services
// and tests receive it rather than importing this module, which keeps the
// connection out of the layers and lets a test point at a throwaway database.

import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema.ts";

export type Db = NodePgDatabase<typeof schema>;

export interface DbHandle {
  db: Db;
  pool: Pool;
  close: () => Promise<void>;
}

export function createDb(connectionString: string): DbHandle {
  const pool = new Pool({ connectionString });
  return {
    db: drizzle(pool, { schema }),
    pool,
    close: () => pool.end(),
  };
}
