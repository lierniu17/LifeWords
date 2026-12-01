// Contract for the voice-command listener (brake / fatigue / replay).
//
// These are not teaching answers. The endpoint transcribes one short clip and
// returns a command; it never writes evidence, changes a stage or touches the
// summary.

import { z } from "@hono/zod-openapi";

export const VoiceCommandInputSchema = z
  .object({
    learner_id: z.string().min(1),
    session_id: z.string().min(1),
    context: z.enum(["session", "summary", "recap"]),
    audio_base64: z.string().min(1),
    mime_type: z.string().min(1),
  })
  .openapi("VoiceCommandInput");

export const VoiceCommandResponseSchema = z
  .object({
    command: z.enum(["wait", "fatigue", "replay", "none"]),
    transcript: z.string(),
    confidence: z.number().optional(),
  })
  .openapi("VoiceCommandResponse");
