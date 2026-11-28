// Service layer — the one familiarity question asked during scene_priming.
//
// PRD: the Agent probes whether the learner usually makes phone calls, and
// slows the priming when they do not. This is NOT a teaching judgement: the
// answer never becomes MasteryEvidence, never lights a word and never appears
// in the session summary. It only chooses whether the client appends one
// reassurance sentence before group 1.
//
// Ambiguous, empty and failed transcriptions all resolve to "unfamiliar" so the
// lesson can continue; the caller still gets a 200 and a usable answer.

import { classifyFamiliarity } from "@app/shared";
import type { z } from "zod";
import type { Db } from "../db/client.ts";
import { findSceneProgress } from "../repositories/scene-progress-repository.ts";
import { findSession } from "../repositories/session-repository.ts";
import type {
  PrimingIntentInputSchema,
  PrimingIntentResponseSchema,
} from "../schemas/priming-intent.ts";
import type { VoiceAdapters } from "../voice/index.ts";
import { decodeAudio } from "./session-turn-support.ts";

type Input = z.infer<typeof PrimingIntentInputSchema>;
type Result = z.infer<typeof PrimingIntentResponseSchema>;

export type PrimingIntentServiceResult =
  | { ok: true; value: Result }
  | { ok: false; reason: "not_found" | "forbidden" | "invalid_state"; message: string };

const UNFAMILIAR: Result = {
  familiar: false,
  transcript: "",
  confidence: 0,
  reason: "unavailable",
};

export async function interpretPrimingIntent(
  deps: { db: Db; voice: VoiceAdapters },
  input: Input,
): Promise<PrimingIntentServiceResult> {
  const session = await findSession(deps.db, input.session_id);
  if (!session) return { ok: false, reason: "not_found", message: "会话不存在" };
  if (session.learner_id !== input.learner_id) {
    return { ok: false, reason: "forbidden", message: "这个会话不属于你" };
  }
  if (session.status !== "active") {
    return { ok: false, reason: "invalid_state", message: "会话已经结束" };
  }

  const progress = await findSceneProgress(deps.db, session.learner_id, session.scene_id);
  if (progress?.stage !== "scene_priming") {
    return { ok: false, reason: "invalid_state", message: "现在不在场景铺垫阶段" };
  }

  const audio = decodeAudio(input.audio_base64, input.mime_type);
  let heard: Awaited<ReturnType<VoiceAdapters["stt"]["transcribe"]>> | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      heard = await deps.voice.stt.transcribe({ audio });
      break;
    } catch {
      // Silent retry; both failures fall back to the default below.
    }
  }

  if (!heard) return { ok: true, value: { ...UNFAMILIAR } };

  const transcript = heard.transcript.trim();
  const familiarity = classifyFamiliarity(transcript);
  return {
    ok: true,
    value: {
      familiar: familiarity === "familiar",
      transcript,
      confidence: heard.confidence,
      reason:
        familiarity === "familiar"
          ? "familiar"
          : transcript.length === 0
            ? "unclear"
            : "unfamiliar",
    },
  };
}
