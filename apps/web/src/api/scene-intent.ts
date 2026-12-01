// 对接层 — the one pre-session voice call.
//
// The scene picker has no session id, so it cannot use the turn endpoint. This
// posts one recorded clip to the Bridge and returns the matched scene plus a
// spoken-friendly miss message.

import { api } from "./client.ts";

export interface SceneIntentResponse {
  matched: boolean;
  scene_id: string | null;
  transcript: string;
  confidence?: number;
  message: string | null;
}

export function postSceneIntent(input: {
  learnerId: string;
  audioBase64: string;
  mimeType: string;
}): Promise<SceneIntentResponse> {
  return api.post<SceneIntentResponse>("/scene-intent", {
    learner_id: input.learnerId,
    audio_base64: input.audioBase64,
    mime_type: input.mimeType,
  });
}
