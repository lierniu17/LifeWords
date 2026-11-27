// The database schema — the single source of truth for table structure.
//
// `drizzle-kit generate` derives the SQL migrations from this file and
// `$inferSelect` derives row types, so the two cannot drift.
//
// Batch 1 (engineering skeleton) deliberately defines ONE table. The domain
// tables named in the spec (`learners`, `sessions`, `mastery_evidence`,
// `session_summaries`, `scene_progress`, `rate_limit_counters`,
// `telemetry_events`) belong to batch 2, so adding them here now would be
// out-of-scope schema that no batch-1 behaviour uses.
//
// `service_meta` exists for a different reason: it gives the migration pipeline
// one real table to create, so `db:migrate:local` and the throwaway test
// database can be proven end-to-end (create -> migrate -> write -> read) before
// any domain table exists. It is a key/value bag, not business state.

import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const serviceMeta = pgTable("service_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  // timestamptz, not a bare timestamp: the value must mean the same instant
  // regardless of the server's session timezone.
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ServiceMetaRow = typeof serviceMeta.$inferSelect;
export type NewServiceMetaRow = typeof serviceMeta.$inferInsert;
