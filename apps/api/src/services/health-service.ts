// Service layer — what "healthy" means.
//
// The rule: the Bridge is healthy when its database answers. A failed ping is
// an ordinary outcome of this check, not an exception, so it is returned as
// data and the route maps it onto 503.

import type { Db } from "../db/client.ts";
import * as repo from "../repositories/health-repository.ts";
import type { Health } from "../schemas/health.ts";

export async function checkHealth(db: Db, version: string): Promise<Health> {
  try {
    await repo.pingDatabase(db);
    return { ok: true, db: "ok", version };
  } catch (err) {
    // One JSON object per line so a log collector can index `event` as a field.
    console.error(
      JSON.stringify({
        event: "health.db_error",
        message: err instanceof Error ? err.message : String(err),
      }),
    );
    return { ok: false, db: "error", version };
  }
}
