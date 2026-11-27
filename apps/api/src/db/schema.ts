// The database schema — the single source of truth for table structure.
//
// `drizzle-kit generate` derives the SQL migrations from this file and
// `$inferSelect` derives row types, so the two cannot drift.
//
// AC-29: NO table has an audio column or blob. Raw audio never reaches the
// Bridge's storage; adapters hold it for the duration of one call only.
// `evidence` and `session_summaries` are append-only: repositories expose
// insert/select for them and deliberately no update/delete.
//
// `service_meta` remains from batch 1 as the migration pipeline's canary row.
// `session_events` is the durable SSE log: AC-23 needs reconnect-with-
// Last-Event-ID to work after a process restart, which an in-memory ring
// buffer cannot promise.

import type { AgentEvent } from "@app/shared";
import {
  bigserial,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const serviceMeta = pgTable("service_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Anonymous device identity. The Bridge treats it as a partition key, not proof (AC-1). */
export const learners = pgTable("learners", {
  learnerId: text("learner_id").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    sessionId: text("session_id").primaryKey(),
    learnerId: text("learner_id")
      .notNull()
      .references(() => learners.learnerId),
    sceneId: text("scene_id").notNull(),
    /** active | completed | ended_early | time_limit */
    status: text("status").notNull().default("active"),
    /** Client IP for the IP-dimension limits; stored for accounting only. */
    ip: text("ip"),
    turnCount: integer("turn_count").notNull().default(0),
    /** Monotonic per-session SSE sequence; updated atomically on append. */
    lastEventSeq: integer("last_event_seq").notNull().default(0),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (table) => [
    index("sessions_learner_started_idx").on(table.learnerId, table.startedAt),
    index("sessions_ip_started_idx").on(table.ip, table.startedAt),
  ],
);

/** Where one learner currently is in a scene. Stage transitions go through advance_stage. */
export const sceneProgress = pgTable(
  "scene_progress",
  {
    learnerId: text("learner_id").notNull(),
    sceneId: text("scene_id").notNull(),
    groupIndex: integer("group_index").notNull().default(1),
    wordIndex: integer("word_index").notNull().default(0),
    currentWord: text("current_word").notNull(),
    /** scene_priming | icon_guided | text_priority | real_interface */
    stage: text("stage").notNull().default("scene_priming"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.learnerId, table.sceneId] })],
);

/** One judged practice record. Append-only (AC-26). */
export const masteryEvidence = pgTable(
  "mastery_evidence",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    learnerId: text("learner_id").notNull(),
    sessionId: text("session_id").notNull(),
    sceneId: text("scene_id").notNull(),
    /** scene_priming is rejected before insert. */
    stage: text("stage").notNull(),
    word: text("word").notNull(),
    correct: boolean("correct").notNull(),
    responseLatencyMs: integer("response_latency_ms").notNull(),
    hadFallback: boolean("had_fallback").notNull(),
    /** 0 | 1 | 2 | 3; 0 means no fallback. */
    fallbackLevel: integer("fallback_level").notNull(),
    /** Contract timestamp, epoch ms. */
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("mastery_evidence_learner_word_stage_idx").on(table.learnerId, table.word, table.stage),
    index("mastery_evidence_session_idx").on(table.sessionId),
  ],
);

/** The append-only trajectory record written at session end (AC-27). */
export const sessionSummaries = pgTable("session_summaries", {
  sessionId: text("session_id").primaryKey(),
  learnerId: text("learner_id").notNull(),
  date: timestamp("date", { withTimezone: true }).notNull(),
  visitedScenes: jsonb("visited_scenes").$type<string[]>().notNull(),
  strugglingWords: jsonb("struggling_words").$type<string[]>().notNull(),
  fallbackCount: integer("fallback_count").notNull(),
  userChoice: text("user_choice").notNull(),
  emotionalSignal: text("emotional_signal").notNull(),
  /** Always [] in phase 1 — cross-session mastery is not claimed. */
  wordsMastered: jsonb("words_mastered").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Persistent limit counters. Restarting the Bridge must not reset a learner's
 * daily allowance (AC-28), so these live in PostgreSQL, not process memory.
 * `bucket` is a composed key such as `daily:learner:<id>:2026-11-27`.
 */
export const rateLimitCounters = pgTable(
  "rate_limit_counters",
  {
    bucket: text("bucket").primaryKey(),
    /** learner | ip */
    scope: text("scope").notNull(),
    scopeValue: text("scope_value").notNull(),
    /** daily_sessions | concurrent_sessions */
    metric: text("metric").notNull(),
    /** Local day key, or "current" for concurrency mirrors. */
    windowKey: text("window_key").notNull(),
    count: integer("count").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("rate_limit_scope_idx").on(table.scope, table.scopeValue, table.metric)],
);

/** Session completion, fallback distribution, latency, confidence, tool failures. */
export const telemetryEvents = pgTable(
  "telemetry_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    /** session_started | session_ended | fallback_level | first_token_latency | stt_confidence | tool_call_failed */
    event: text("event").notNull(),
    sessionId: text("session_id"),
    learnerId: text("learner_id"),
    value: doublePrecision("value"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("telemetry_event_recorded_idx").on(table.event, table.recordedAt)],
);

/**
 * Durable SSE log. Every event has a per-session monotonic `seq` that doubles
 * as the SSE id, so `Last-Event-ID` resumes exactly after the last delivered
 * event and no replay can duplicate a delivered id (AC-23).
 */
export const sessionEvents = pgTable(
  "session_events",
  {
    sessionId: text("session_id").notNull(),
    seq: integer("seq").notNull(),
    type: text("type").notNull(),
    event: jsonb("event").$type<AgentEvent>().notNull(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.sessionId, table.seq] })],
);

export type ServiceMetaRow = typeof serviceMeta.$inferSelect;
export type NewServiceMetaRow = typeof serviceMeta.$inferInsert;
export type LearnerRow = typeof learners.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;
export type SceneProgressRow = typeof sceneProgress.$inferSelect;
export type MasteryEvidenceRow = typeof masteryEvidence.$inferSelect;
export type NewMasteryEvidenceRow = typeof masteryEvidence.$inferInsert;
export type SessionSummaryRow = typeof sessionSummaries.$inferSelect;
export type RateLimitCounterRow = typeof rateLimitCounters.$inferSelect;
export type TelemetryEventRow = typeof telemetryEvents.$inferSelect;
export type SessionEventRow = typeof sessionEvents.$inferSelect;
