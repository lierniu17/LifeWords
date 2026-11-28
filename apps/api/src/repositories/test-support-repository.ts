// Repository layer — test support only.
//
// Kept in the repository layer rather than inlined into the route because
// database access belongs here even when the caller is a test: the moment a
// route queries directly, the "only repositories touch the database" rule has
// an exception, and exceptions are how layering erodes.

import { getTableName, is, sql } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import type { Db } from "../db/client.ts";
import * as schema from "../db/schema.ts";

/**
 * Every table declared in db/schema.ts, discovered rather than listed.
 *
 * A hand-kept list goes stale the first time someone adds a table and forgets
 * this file: the new table survives every reset, its rows pile up across E2E
 * specs, and the suite starts failing only when run as a whole. Reading the
 * schema module means a new table is covered the moment it exists.
 */
const tables = Object.values(schema as Record<string, unknown>).filter((v): v is PgTable =>
  is(v, PgTable),
);

/**
 * Empty every table in one statement.
 *
 * `CASCADE` drops dependent rows, and `RESTART IDENTITY` rewinds sequences so a
 * reset behaves like a fresh database. One TRUNCATE statement means foreign
 * keys never need to be deferred.
 */
export async function truncateAll(db: Db): Promise<void> {
  if (tables.length === 0) return;

  const names = tables.map((table) => `"${getTableName(table).replace(/"/g, '""')}"`).join(", ");
  await db.execute(sql.raw(`TRUNCATE TABLE ${names} RESTART IDENTITY CASCADE`));
}
