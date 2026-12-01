// Voice-adapter contracts — three narrow interfaces, no provider chosen yet.
//
// The provider is undecided (spec "待定项"), so nothing here names a vendor.
// The shapes must absorb the two forms we know are plausible:
//
//   * confidence may be sentence-level only, or word-level too (`wordConfidences`
//     is optional — a provider that cannot produce it simply omits it);
//   * audio may leave the browser directly to the provider (`browser_direct`,
//     with a short-lived token) or travel through the Bridge (`backend_proxy`).
//
// Implementations live per tier. The Bridge ships a scripted stub for tests and
// E2E, plus empty real adapters with TODOs until a provider is selected.

import type { ExpectedResponse, ScriptSegment, TeachingStage } from "./types.ts";

// ---------------------------------------------------------------------------
// Audio frames
// ---------------------------------------------------------------------------

/**
 * A chunk of audio in memory. There is deliberately NO persistence type for
 * this: raw audio never reaches the database (AC-29). Adapters may hold a
 * chunk for the duration of a call and must drop it afterwards.
 */
export interface AudioChunk {
  data: Uint8Array;
  encoding: "pcm16" | "webm-opus" | "wav" | "mp3" | "unknown";
}

/**
 * How the audio travels. `browser_direct` adapters issue a short-lived token;
 * `backend_proxy` adapters receive frames on the Bridge.
 */
export type VoiceTransport = "browser_direct" | "backend_proxy";

export interface VoiceSessionToken {
  token: string;
  /** epoch ms */
  expiresAt: number;
}

// ---------------------------------------------------------------------------
// STT
// ---------------------------------------------------------------------------

export interface WordConfidence {
  word: string;
  confidence: number;
  /** Optional timing, when the provider reports it. */
  startMs?: number;
  endMs?: number;
}

export interface SttResult {
  transcript: string;
  /** Sentence-level confidence. Telemetry only: no judgement reads it (AC-17).
   *  Omitted by services that do not report one. */
  confidence?: number;
  /** Optional word-level detail; providers that cannot supply it omit it. */
  wordConfidences?: WordConfidence[];
  isFinal: boolean;
  language?: string;
}

export interface SttAudioInput {
  audio: AudioChunk;
  sampleRateHz?: number;
  language?: string;
}

export interface SttAdapter {
  readonly transport: VoiceTransport;
  transcribe(input: SttAudioInput): Promise<SttResult>;
  /** Only meaningful for `browser_direct`; omitted by proxy adapters. */
  issueSessionToken?(learnerId: string, sessionId: string): Promise<VoiceSessionToken>;
}

// ---------------------------------------------------------------------------
// TTS
// ---------------------------------------------------------------------------

export interface TtsRequest {
  text: string;
  voice?: string;
  /** 1 is normal; fallback rung 1 asks for slower speech. */
  speed?: number;
}

export interface TtsResult {
  audio: AudioChunk;
  format: AudioChunk["encoding"];
  durationMs?: number;
  /** True when the audio came from the pre-synthesised cache. */
  cached: boolean;
}

export interface TtsAdapter {
  readonly transport: VoiceTransport;
  synthesize(request: TtsRequest): Promise<TtsResult>;
}

// ---------------------------------------------------------------------------
// Pre-synthesised script audio (the 700ms first-token lever)
// ---------------------------------------------------------------------------

/**
 * Cache keyed by the exact `agentScript` text. Scripted teaching lines are
 * synthesised at content-build time; only improvised turns go through live TTS
 * (PRD section 5). Keying on text rather than unit id means a reworded script
 * misses the cache instead of silently playing the old words.
 */
export interface TtsCache {
  get(agentScriptText: string): Promise<TtsResult | null>;
  put(agentScriptText: string, result: TtsResult): Promise<void>;
}

// ---------------------------------------------------------------------------
// LLM
// ---------------------------------------------------------------------------

export type LlmIntent = "repeat" | "identify" | "refuse" | "hold_on" | "unknown";

export interface LlmTurnInput {
  stage: TeachingStage;
  agent_script: ScriptSegment[];
  learner_transcript?: string;
  expected_response: ExpectedResponse;
  /** Optional trimmed conversation context; the Bridge decides how much. */
  recent_turns?: { role: "learner" | "agent"; text: string }[];
}

export interface LlmTurnOutput {
  /** The line to speak; the teaching judgement itself is never made here. */
  text: string;
  intent: LlmIntent;
}

export interface LlmAdapter {
  respond(input: LlmTurnInput): Promise<LlmTurnOutput>;
}
