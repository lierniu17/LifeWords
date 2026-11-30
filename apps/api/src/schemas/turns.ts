// Schemas layer — one spoken/tapped teaching turn, plus the server-side resume
// point.
//
// A turn is a discriminated union on `mode`:
//
//   start       begin (or resume at) a group; advances scene_priming or resets
//               the stored position to the requested group's first word.
//   repeat_end  the learner confirmed the repeat without audio.
//   tap         the learner tapped a candidate (no STT).
//   voice       one recorded turn: STT, then the same recording/advance path.
//
// `had_fallback` is derived from `fallback_level` on the server, so the two can
// never disagree in the evidence row.

import { z } from "@hono/zod-openapi";
import { TeachingStageSchema, TeachingUnitSchema } from "./tools.ts";

export const TurnContextSchema = z.enum(["repeat", "verify", "recap"]);
export const FallbackLevelValueSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
]);

export const SessionTurnInputSchema = z
  .discriminatedUnion("mode", [
    z.object({
      mode: z.literal("start"),
      learner_id: z.string().min(1),
      /** AC-24: a resumed group restarts at its first word. */
      group_index: z.number().int().min(1).max(4).optional(),
      word_index: z.number().int().nonnegative().optional(),
    }),
    z.object({
      mode: z.literal("repeat_end"),
      learner_id: z.string().min(1),
      learner_confirmed: z.boolean().optional(),
    }),
    z.object({
      mode: z.literal("tap"),
      learner_id: z.string().min(1),
      context: z.literal("verify"),
      selected_word: z.string().min(1),
      response_latency_ms: z.number().int().nonnegative(),
      fallback_level: FallbackLevelValueSchema,
    }),
    z.object({
      mode: z.literal("voice"),
      learner_id: z.string().min(1),
      context: TurnContextSchema,
      audio_base64: z.string().min(1),
      mime_type: z.string().min(1),
      response_latency_ms: z.number().int().nonnegative().optional(),
      fallback_level: FallbackLevelValueSchema.optional(),
      /** Misses in a row on this prompt; the second one drops a rung (AC-17). */
      consecutive_misses: z.number().int().nonnegative().optional(),
    }),
  ])
  .openapi("SessionTurnInput");

export const SessionTurnResultSchema = z
  .object({
    kind: z.enum(["state", "judged", "repeat", "recap", "confirm", "fallback", "paused", "wait"]),
    transcript: z.string().optional(),
    confidence: z.number().optional(),
    band: z.enum(["high", "medium", "low"]).optional(),
    /** Which speaker produced the line (AC-25: cache means live TTS failed). */
    spoken_text: z.string().optional(),
    tts_source: z.enum(["live", "cache"]).optional(),
    stt_attempts: z.number().int().optional(),
    correct: z.boolean().optional(),
    evidence_recorded: z.boolean(),
    /** Present when an unrecognised answer/STT failure dropped to a rung. */
    fallback_level: FallbackLevelValueSchema.optional(),
    stage: TeachingStageSchema,
    group_index: z.number().int(),
    word_index: z.number().int(),
    current_word: z.string(),
    lit_words: z.array(z.string()),
    struggling_words: z.array(z.string()),
    word_complete: z.boolean(),
    group_complete: z.boolean(),
    scene_complete: z.boolean(),
    struggling_word: z.string().nullable(),
    next_unit: TeachingUnitSchema.nullable(),
    reason: z.string().optional(),
    message: z.string().optional(),
  })
  .openapi("SessionTurnResult");

export const SessionProgressSchema = z
  .object({
    group_index: z.number().int(),
    word_index: z.number().int(),
    stage: TeachingStageSchema,
    current_word: z.string(),
  })
  .openapi("SessionProgress");

export const SessionProgressResponseSchema = z
  .object({
    session_id: z.string(),
    learner_id: z.string(),
    scene_id: z.string(),
    progress: SessionProgressSchema,
    lit_words: z.array(z.string()),
    struggling_words: z.array(z.string()),
  })
  .openapi("SessionProgressResponse");
