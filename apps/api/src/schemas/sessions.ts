// Schemas layer — session lifecycle contracts.
//
// Identity is deliberately thin: `learner_id` is a client-generated partition
// key, not a credential (AC-1). The schema enforces "present and plausible
// length", nothing about who the learner is.

import { z } from "@hono/zod-openapi";
import { SessionProgressSchema } from "./turns.ts";

export const CreateSessionInputSchema = z
  .object({
    learner_id: z.string().min(1).max(128).openapi({ example: "lw_9f8c2e71" }),
    scene_id: z.string().min(1).openapi({ example: "phone_call_incoming" }),
  })
  .openapi("CreateSessionInput");

export const SessionStatusValueSchema = z.enum([
  "active",
  "completed",
  "ended_early",
  "time_limit",
]);

export const CreateSessionResponseSchema = z
  .object({
    session_id: z.string(),
    learner_id: z.string(),
    scene_id: z.string(),
    status: SessionStatusValueSchema,
    /** Sequence of the last event stored at creation; the SSE resume point. */
    last_event_id: z.number().int(),
    /** AC-24: the stored group boundary, so a returning learner resumes there. */
    progress: SessionProgressSchema,
  })
  .openapi("CreateSessionResponse");

export const EndSessionInputSchema = z
  .object({
    reason: z.enum(["completed", "ended_early", "time_limit"]),
    /** PRD 13.3: three silence timeouts feed the emotional signal. */
    silence_timeouts: z.number().int().nonnegative().optional(),
    /** The learner said "累了"/"不学了". */
    explicit_fatigue: z.boolean().optional(),
  })
  .openapi("EndSessionInput");

export const SessionSummarySchema = z
  .object({
    session_id: z.string(),
    date: z.number().int(),
    visited_scenes: z.array(z.string()),
    struggling_words: z.array(z.string()),
    fallback_count: z.number().int(),
    user_choice: z.enum(["selected_scene", "completed", "ended_early", "time_limit"]),
    emotional_signal: z.enum(["neutral", "engaged", "frustrated", "tired"]),
    words_mastered: z.array(z.string()),
  })
  .openapi("SessionSummary");

/**
 * A refused session start. HTTP 429 is for the client's routing; the learner
 * hears `message`, which is a full sentence and never a code (AC-28).
 */
export const RateLimitedResponseSchema = z
  .object({
    error: z.string().openapi({ example: "今天学得够多了，明天再来。" }),
    dimension: z.string(),
    voice_text: z.string(),
  })
  .openapi("RateLimitedResponse");

export const ApiErrorSchema = z
  .object({
    error: z.string(),
    fields: z.record(z.string(), z.string()).optional(),
  })
  .openapi("ApiError");
