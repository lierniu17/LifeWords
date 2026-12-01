// Contract for scripted-line speech.
//
// The response is raw audio, not JSON, so only the request lives here. Text is
// capped: scripted lines are short, and the cap bounds what one request can
// bill. The session pair gates the endpoint the same way voice-command does.

import { z } from "@hono/zod-openapi";

export const SPEECH_TEXT_MAX = 200;

export const SpeechInputSchema = z
  .object({
    learner_id: z.string().min(1),
    session_id: z.string().min(1),
    text: z.string().trim().min(1).max(SPEECH_TEXT_MAX),
  })
  .openapi("SpeechInput");
