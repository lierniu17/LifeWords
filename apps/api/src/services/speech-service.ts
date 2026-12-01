// Service layer — voice one scripted line with the provider TTS.
//
// The session must exist and belong to the learner (any status: the summary
// stage speaks after the session has ended). Stub mode has no playable audio,
// so it reports `stubbed` and the browser keeps its own speechSynthesis. Only
// encodings a browser <audio> element can play are served; anything else is
// treated as stubbed for the same reason. Nothing is written to the database.

import type { AudioChunk } from "@app/shared";
import type { z } from "zod";
import type { Db } from "../db/client.ts";
import { findSession } from "../repositories/session-repository.ts";
import type { SpeechInputSchema } from "../schemas/speech.ts";
import type { VoiceAdapters } from "../voice/index.ts";

type Input = z.infer<typeof SpeechInputSchema>;

const PLAYABLE: Partial<Record<AudioChunk["encoding"], string>> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
};

export type SpeechServiceResult =
  | { ok: true; value: { data: Uint8Array; mimeType: string } }
  | {
      ok: false;
      reason: "not_found" | "forbidden" | "stubbed" | "unavailable";
      message: string;
    };

export async function synthesizeLine(
  deps: { db: Db; voice: VoiceAdapters },
  input: Input,
): Promise<SpeechServiceResult> {
  const session = await findSession(deps.db, input.session_id);
  if (!session) return { ok: false, reason: "not_found", message: "会话不存在" };
  if (session.learner_id !== input.learner_id) {
    return { ok: false, reason: "forbidden", message: "这个会话不属于你" };
  }
  if (deps.voice.stubbed) {
    return { ok: false, reason: "stubbed", message: "未接入语音合成" };
  }

  let result: Awaited<ReturnType<VoiceAdapters["tts"]["synthesize"]>>;
  try {
    result = await deps.voice.tts.synthesize({ text: input.text });
  } catch {
    return { ok: false, reason: "unavailable", message: "语音合成暂时不可用" };
  }

  const mimeType = PLAYABLE[result.audio.encoding];
  if (!mimeType) return { ok: false, reason: "stubbed", message: "音频格式无法播放" };
  return { ok: true, value: { data: result.audio.data, mimeType } };
}
