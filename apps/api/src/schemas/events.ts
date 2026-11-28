// Schemas layer — the SSE event contract.
//
// Mirrors `AgentEvent` in @app/shared: runtime validation, TS types and the
// OpenAPI stream documentation all come from this one definition. The `done`
// event carries the lit-word set and NO next-step options (AC-20/AC-23).
//
// Every event has an `id` (the per-session sequence as a decimal string) and
// an `at` epoch-ms timestamp, so a reconnect can resume and dedupe.

import { z } from "@hono/zod-openapi";

export const SessionStatusSchema = z.enum([
  "priming",
  "teaching",
  "group_complete",
  "summary",
  "paused",
]);

const base = {
  id: z.string().openapi({ example: "7" }),
  at: z.number().int().openapi({ example: 1_700_000_000_000 }),
};

export const AgentEventSchema = z
  .discriminatedUnion("type", [
    z.object({
      ...base,
      type: z.literal("thinking"),
      text: z.string(),
    }),
    z.object({
      ...base,
      type: z.literal("tool_call"),
      name: z.string(),
      arguments: z.record(z.string(), z.unknown()),
    }),
    z.object({
      ...base,
      type: z.literal("tool_result"),
      name: z.string(),
      ok: z.boolean(),
      payload: z.unknown(),
    }),
    z.object({
      ...base,
      type: z.literal("content"),
      text: z.string(),
      emphasis_word: z.string().optional(),
    }),
    z.object({
      ...base,
      type: z.literal("status"),
      state: SessionStatusSchema,
      text: z.string().optional(),
    }),
    z.object({
      ...base,
      type: z.literal("done"),
      lit_words: z.array(z.string()),
    }),
  ])
  .openapi("AgentEvent");

export type AgentEventDto = z.infer<typeof AgentEventSchema>;

/** SSE query: follow live events, or replay what is already stored. */
export const EventStreamQuerySchema = z.object({
  follow: z
    .enum(["0", "1"])
    .optional()
    .openapi({ param: { name: "follow", in: "query" }, example: "1" }),
});
