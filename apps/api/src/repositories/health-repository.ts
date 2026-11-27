// Repository layer — the health probe's database ping.
//
// A trivial query still lives here rather than in the route or the service:
// "only repositories touch the database" has no exceptions, because exceptions
// are how layering erodes.

import { sql } from "drizzle-orm";
import type { Db } from "../db/client.ts";

/** Resolves when PostgreSQL answers a query; rejects with pg's own error otherwise. */
export async function pingDatabase(db: Db): Promise<void> {
  await db.execute(sql`select 1`);
}
