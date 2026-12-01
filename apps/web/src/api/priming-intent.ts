// 对接层 — the scene-priming familiarity probe.
//
// It is not a turn and not evidence: one short clip in, one familiar/unfamiliar
// answer out. The caller appends the reassurance sentence when unfamiliar.

import { api } from "./client.ts";

export interface PrimingIntentResponse {
  familiar: boolean;
  transcript: string;
  confidence?: number;
  reason: "familiar" | "unfamiliar" | "unclear" | "unavailable";
}

export function postPrimingIntent(input: {
  learnerId: string;
  sessionId: string;
  audioBase64: string;
  mimeType: string;
}): Promise<PrimingIntentResponse> {
  return api.post<PrimingIntentResponse>("/priming-intent", {
    learner_id: input.learnerId,
    session_id: input.sessionId,
    audio_base64: input.audioBase64,
    mime_type: input.mimeType,
  });
}
