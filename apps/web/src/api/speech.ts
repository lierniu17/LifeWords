// 对接层 — one scripted line voiced by the Bridge TTS.
//
// Resolves to null when the Bridge has no provider voice (stub mode, 204); the
// caller then speaks the line itself. Any other failure throws ApiRequestError.

import { api } from "./client.ts";

export function postSpeech(input: {
  learnerId: string;
  sessionId: string;
  text: string;
}): Promise<Blob | null> {
  return api.postForBlob("/speech", {
    learner_id: input.learnerId,
    session_id: input.sessionId,
    text: input.text,
  });
}
