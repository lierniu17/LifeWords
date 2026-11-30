// 对接层 — one short voice command sent to the Bridge.

import { api } from "./client.ts";

export type VoiceCommand = "wait" | "fatigue" | "replay" | "none";

export interface VoiceCommandResponse {
  command: VoiceCommand;
  transcript: string;
  confidence?: number;
}

export function postVoiceCommand(input: {
  learnerId: string;
  sessionId: string;
  context: "session" | "summary" | "recap";
  audioBase64: string;
  mimeType: string;
}): Promise<VoiceCommandResponse> {
  return api.post<VoiceCommandResponse>("/voice-command", {
    learner_id: input.learnerId,
    session_id: input.sessionId,
    context: input.context,
    audio_base64: input.audioBase64,
    mime_type: input.mimeType,
  });
}
