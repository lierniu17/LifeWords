// Service layer — one short voice command (brake / fatigue / replay).
//
// The session must exist and belong to the learner, but any status is allowed:
// the summary stage needs "再听一遍" after the session has already ended. No
// database writes and no teaching judgement; the classifier is the shared pure
// lookup.

import { classifyVoiceCommand } from "@app/shared";
import type { z } from "zod";
import type { Db } from "../db/client.ts";
import { findSession } from "../repositories/session-repository.ts";
import type {
  VoiceCommandInputSchema,
  VoiceCommandResponseSchema,
} from "../schemas/voice-command.ts";
import type { VoiceAdapters } from "../voice/index.ts";
import { decodeAudio } from "./session-turn-support.ts";

type Input = z.infer<typeof VoiceCommandInputSchema>;
type Result = z.infer<typeof VoiceCommandResponseSchema>;

export type VoiceCommandServiceResult =
  | { ok: true; value: Result }
  | { ok: false; reason: "not_found" | "forbidden"; message: string };

const NONE: Result = { command: "none", transcript: "", confidence: 0 };

export async function interpretVoiceCommand(
  deps: { db: Db; voice: VoiceAdapters },
  input: Input,
): Promise<VoiceCommandServiceResult> {
  const session = await findSession(deps.db, input.session_id);
  if (!session) return { ok: false, reason: "not_found", message: "会话不存在" };
  if (session.learner_id !== input.learner_id) {
    return { ok: false, reason: "forbidden", message: "这个会话不属于你" };
  }

  const audio = decodeAudio(input.audio_base64, input.mime_type);
  let heard: Awaited<ReturnType<VoiceAdapters["stt"]["transcribe"]>> | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      heard = await deps.voice.stt.transcribe({ audio });
      break;
    } catch {
      // A failed command is ignored; the learner can use the icon or act again.
    }
  }
  if (!heard) return { ok: true, value: { ...NONE } };

  const transcript = heard.transcript.trim();
  return {
    ok: true,
    value: {
      command: classifyVoiceCommand(transcript),
      transcript,
      confidence: heard.confidence,
    },
  };
}
