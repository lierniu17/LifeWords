// CLI entry: `pnpm eval:scene phone-call`.
//
// Creates the same throwaway PostgreSQL database the API tests use, runs the
// declarative cases, prints every trajectory assertion and drops the database.
// pass^k stays "pending" until the real voice pipeline exists.

import { createDb } from "../../apps/api/src/db/client.ts";
import { createTestDatabase, dropTestDatabase } from "../../apps/api/test/test-database.ts";
import { formatReport, runEvalSuite } from "./runner.ts";

const SUPPORTED_SCENES: Record<string, string> = {
  "phone-call": "phone_call_incoming",
};

async function main(): Promise<void> {
  const requested = process.argv[2] ?? "phone-call";
  const sceneId = SUPPORTED_SCENES[requested];
  if (!sceneId) {
    console.error(
      `unknown scene "${requested}". supported: ${Object.keys(SUPPORTED_SCENES).join(", ")}`,
    );
    process.exitCode = 1;
    return;
  }

  const testDb = await createTestDatabase();
  const handle = createDb(testDb.url);
  try {
    const report = await runEvalSuite({ db: handle.db, sceneId });
    console.log(formatReport(report));
    if (report.totals.failed > 0) process.exitCode = 1;
  } finally {
    await handle.close();
    await dropTestDatabase(testDb.name);
  }
}

await main();
