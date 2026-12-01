// Contract for the scene-priming familiarity probe.
//
// The learner is already in an active session at stage `scene_priming`. One
// short clip is transcribed and classified by the shared phrase table; no
// evidence, no teaching judgement and no summary field is written.

import { z } from "@hono/zod-openapi";

export const PrimingIntentInputSchema = z
  .object({
    learner_id: z.string().min(1),
    session_id: z.string().min(1),
    audio_base64: z.string().min(1),
    mime_type: z.string().min(1),
  })
  .openapi("PrimingIntentInput");

export const PrimingIntentResponseSchema = z
  .object({
    familiar: z.boolean(),
    transcript: z.string(),
    confidence: z.number().optional(),
    reason: z.enum(["familiar", "unfamiliar", "unclear", "unavailable"]),
  })
  .openapi("PrimingIntentResponse");
