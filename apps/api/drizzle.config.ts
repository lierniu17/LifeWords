import { defineConfig } from "drizzle-kit";

// Generates SQL migrations into migrations/ from src/db/schema.ts, and applies
// them with `drizzle-kit migrate`.
//
//   pnpm --filter @app/api db:generate       schema.ts -> migrations/NNNN_*.sql
//   pnpm --filter @app/api db:migrate:local  apply them to DATABASE_URL
//
// PostgreSQL (ADR 0001) — the template's sqlite/d1 dialect is gone. Tests do not
// use this CLI: they create a throwaway database and run the same migrations
// through drizzle's migrator (test/test-database.ts), so schema and tests can
// never drift.
const DEFAULT_DATABASE_URL = "postgres://lifewords:lifewords@127.0.0.1:5432/lifewords";

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL,
  },
});
