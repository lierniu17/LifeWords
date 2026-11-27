// Service layer — one spoken turn through the voice pipeline (AC-25).
//
// Degradation is explicit and ordered:
//
//   STT fails once  -> retry silently; the learner notices nothing.
//   STT fails twice -> jump to fallback rung 2 and keep teaching.
//   TTS fails       -> play pre-synthesised audio (the requested line's cache
//                      entry, else the cached transition line).
//   both fail       -> pause and PRESERVE progress; never show an error page.
//
// No audio is written anywhere: the chunk is passed to the adapter and dropped.

import {
  type AudioChunk,
  bandFromConfidence,
  type ExpectedResponse,
  type LlmAdapter,
  type SttAdapter,
  type TtsAdapter,
  type TtsCache,
  type TtsResult,
} from "@app/shared";
import type { Db } from "../db/client.ts";
import { recordFirstTokenLatency, recordSttConfidence } from "./telemetry-service.ts";

/** Cached line spoken when live synthesis is unavailable. */
const TRANSITION_LINE = "我们继续，慢慢来。";

export interface VoiceTurnDeps {
  db: Db;
  stt: SttAdapter;
  tts: TtsAdapter;
  cache: TtsCache;
  /** Reserved for intent recognition; not needed for the degradation path. */
  llm?: LlmAdapter;
}

export interface SpokenTurnInput {
  sessionId: string;
  learnerId: string;
  audio: AudioChunk;
  agentScriptText: string;
  expectedResponse?: ExpectedResponse["type"];
  /** Optional epoch ms marking when the learner stopped; enables latency telemetry. */
  turnStartedAt?: number;
}

export type VoiceTurnResult =
  | {
      kind: "heard";
      transcript: string;
      confidence: number;
      band: ReturnType<typeof bandFromConfidence>;
      wordConfidences?: { word: string; confidence: number }[];
      stt_attempts: number;
      tts_source: "live" | "cache";
      spoken_text: string;
      audio: TtsResult;
    }
  | {
      kind: "fallback";
      level: 2;
      reason: "stt_unavailable";
      stt_attempts: number;
      tts_source: "live" | "cache";
      spoken_text: string;
      audio: TtsResult;
    }
  | {
      kind: "paused";
      reason: "tts_unavailable" | "stt_and_tts_unavailable";
      /** The caller must not reset the session; progress stays where it is. */
      preserved_progress: true;
    };

async function speak(
  deps: VoiceTurnDeps,
  text: string,
): Promise<{ audio: TtsResult; source: "live" | "cache"; spokenText: string } | null> {
  try {
    const audio = await deps.tts.synthesize({ text });
    return { audio, source: "live", spokenText: text };
  } catch {
    const direct = await deps.cache.get(text);
    if (direct) return { audio: direct, source: "cache", spokenText: text };
    const transition = await deps.cache.get(TRANSITION_LINE);
    if (transition) {
      return { audio: transition, source: "cache", spokenText: TRANSITION_LINE };
    }
    return null;
  }
}

export async function handleSpokenTurn(
  deps: VoiceTurnDeps,
  input: SpokenTurnInput,
  now: () => number = Date.now,
): Promise<VoiceTurnResult> {
  let sttResult: Awaited<ReturnType<SttAdapter["transcribe"]>> | null = null;
  let sttAttempts = 0;

  for (let attempt = 0; attempt < 2; attempt++) {
    sttAttempts += 1;
    try {
      sttResult = await deps.stt.transcribe({ audio: input.audio });
      break;
    } catch {
      // Silent retry; a second failure is handled below without surfacing a
      // technical error to the learner.
    }
  }

  if (!sttResult) {
    const spoken = await speak(deps, TRANSITION_LINE);
    if (!spoken) {
      return {
        kind: "paused",
        reason: "stt_and_tts_unavailable",
        preserved_progress: true,
      };
    }
    return {
      kind: "fallback",
      level: 2,
      reason: "stt_unavailable",
      stt_attempts: sttAttempts,
      tts_source: spoken.source,
      spoken_text: spoken.spokenText,
      audio: spoken.audio,
    };
  }

  await recordSttConfidence(deps.db, {
    sessionId: input.sessionId,
    learnerId: input.learnerId,
    confidence: sttResult.confidence,
    transcript: sttResult.transcript,
  });

  const spoken = await speak(deps, input.agentScriptText);
  if (!spoken) {
    return {
      kind: "paused",
      reason: "tts_unavailable",
      preserved_progress: true,
    };
  }

  if (input.turnStartedAt !== undefined) {
    await recordFirstTokenLatency(deps.db, {
      sessionId: input.sessionId,
      learnerId: input.learnerId,
      latencyMs: Math.max(0, now() - input.turnStartedAt),
    });
  }

  return {
    kind: "heard",
    transcript: sttResult.transcript,
    confidence: sttResult.confidence,
    band: bandFromConfidence(sttResult.confidence),
    wordConfidences: sttResult.wordConfidences,
    stt_attempts: sttAttempts,
    tts_source: spoken.source,
    spoken_text: spoken.spokenText,
    audio: spoken.audio,
  };
}
