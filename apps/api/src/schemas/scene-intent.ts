// Contract for the pre-session voice scene choice (PRD F02, AC-2).
//
// There is no session yet, so this endpoint cannot use the turn route. It
// transcribes one short clip, matches the scene vocabulary and returns a
// spoken-friendly message when nothing matched. Audio is passed to the adapter
// and dropped; nothing is written (AC-29).

import { z } from "@hono/zod-openapi";

export const SceneIntentInputSchema = z
  .object({
    learner_id: z.string().min(1),
    audio_base64: z.string().min(1),
    mime_type: z.string().min(1),
  })
  .openapi("SceneIntentInput");

export const SceneIntentResponseSchema = z
  .object({
    matched: z.boolean(),
    scene_id: z.string().nullable(),
    transcript: z.string(),
    confidence: z.number().optional(),
    /** Voice-friendly sentence when `matched` is false. */
    message: z.string().nullable(),
  })
  .openapi("SceneIntentResponse");
