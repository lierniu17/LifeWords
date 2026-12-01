// Service layer — the pre-session "which scene did I hear?" lookup.
//
// Same degradation rule as the turn pipeline: one silent STT retry, then a
// voice-friendly sentence instead of an error page. No database, no session,
// no evidence and no audio persistence (AC-29). The vocabulary match is the
// shared pure function so the browser and Bridge cannot disagree.

import { matchSceneIntent } from "@app/shared";
import type { VoiceAdapters } from "../voice/index.ts";
import { decodeAudio } from "./session-turn-support.ts";

export interface SceneIntentInput {
  audioBase64: string;
  mimeType: string;
}

export interface SceneIntentResult {
  matched: boolean;
  sceneId: string | null;
  transcript: string;
  confidence?: number;
  message: string | null;
}

const STT_UNAVAILABLE = "语音暂时用不了，先点一下卡片。";
const NO_MATCH = "没听清，点一下卡片也行。";

export async function interpretSceneIntent(
  voice: VoiceAdapters,
  input: SceneIntentInput,
): Promise<SceneIntentResult> {
  const audio = decodeAudio(input.audioBase64, input.mimeType);

  let heard: Awaited<ReturnType<VoiceAdapters["stt"]["transcribe"]>> | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      heard = await voice.stt.transcribe({ audio });
      break;
    } catch {
      // Silent retry; a second failure is handled below.
    }
  }

  if (!heard) {
    return {
      matched: false,
      sceneId: null,
      transcript: "",
      confidence: 0,
      message: STT_UNAVAILABLE,
    };
  }

  const sceneId = matchSceneIntent(heard.transcript);
  return {
    matched: sceneId !== null,
    sceneId,
    transcript: heard.transcript,
    confidence: heard.confidence,
    message: sceneId ? null : NO_MATCH,
  };
}
