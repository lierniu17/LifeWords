// Vitest global setup/teardown — one throwaway PostgreSQL database per run.
//
// `setup` runs before any test file (and before Vitest forks workers), creates
// the database and applies migrations; `teardown` drops it even when the suite
// fails. This is the "测试启动时建库、跑迁移、结束后删" contract in one place.

import {
  clearPersistedTestDatabase,
  createTestDatabase,
  dropTestDatabase,
  persistTestDatabase,
  readPersistedTestDatabase,
} from "./test-database.ts";

export async function setup(): Promise<void> {
  const testDb = await createTestDatabase();
  persistTestDatabase(testDb);
  console.log(`[test-db] created ${testDb.name}`);
}

export async function teardown(): Promise<void> {
  const testDb = readPersistedTestDatabase();
  if (testDb) {
    await dropTestDatabase(testDb.name);
    console.log(`[test-db] dropped ${testDb.name}`);
  }
  clearPersistedTestDatabase();
}
