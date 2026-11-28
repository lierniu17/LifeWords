// Turn-taking lookups: when silence means "done" and when speech means
// "stop talking" (AC-18/AC-19).
//
// Client VAD only reports "voice / silence"; these pure functions decide what
// that means. No model call is involved, which is why the behaviour is stable
// enough to enumerate in tests.

import type { ExpectedResponse } from "./types.ts";

// ---------------------------------------------------------------------------
// Pause / end-of-turn detection (AC-18)
// ---------------------------------------------------------------------------

/**
 * Phrases that mean "hold on", so a silence right after them is NOT the end of
 * the learner's turn. Kept as data so adding a dialect phrase is a one-line
 * change, not a code branch.
 */
export const DELAY_PHRASES = [
  "等一下",
  "等一下下",
  "等等",
  "我看看",
  "我想想",
  "让我想想",
  "稍等",
  "别急",
  "慢点",
] as const;

/** AC-18: never wait longer than 15 seconds, even after a delay phrase. */
export const MAX_TURN_WAIT_MS = 15_000;

const TRAILING_PUNCTUATION = /[\s。！？!?，,、.…~～]+$/u;

/** Whether the last transcript ends with a "hold on" phrase. */
export function endsWithDelayPhrase(transcript: string): boolean {
  const normalized = transcript.trim().replace(TRAILING_PUNCTUATION, "");
  return DELAY_PHRASES.some((phrase) => normalized.endsWith(phrase));
}

/**
 * Whether the transcript contains a "hold on" phrase anywhere. The command
 * listener uses this: "等一下，再听一遍" is still a request for time, even
 * though the delay phrase is not the last thing said.
 */
export function containsDelayPhrase(transcript: string): boolean {
  const normalized = transcript.trim();
  if (normalized.length === 0) return false;
  return DELAY_PHRASES.some((phrase) => normalized.includes(phrase));
}

export interface TurnEndInput {
  /** The VAD has reported silence for the configured window. */
  silenceDetected: boolean;
  /** Last STT transcript for this turn (may be empty). */
  lastTranscript: string;
  /** What the current teaching unit asked the learner to do. */
  expectedResponse: ExpectedResponse["type"];
  /** How long we have already been waiting in this turn. */
  waitedMs: number;
}

export type TurnEndReason =
  | "silence_not_detected"
  | "delay_phrase"
  | "expects_identification"
  | "expects_confirmation"
  | "wait_cap_reached"
  | "silence";

export type TurnEndDecision =
  | { action: "wait"; reason: TurnEndReason }
  | { action: "submit"; reason: TurnEndReason };

/**
 * Decide whether to submit the turn or keep waiting.
 *
 * Order matters: the 15s cap wins over a delay phrase, so "等一下" cannot hold
 * the session forever. Otherwise a delay phrase or an identification /
 * confirmation expectation keeps the turn open (the learner may still act).
 */
export function decideTurnEnd(input: TurnEndInput): TurnEndDecision {
  if (!input.silenceDetected) {
    return { action: "wait", reason: "silence_not_detected" };
  }

  if (input.waitedMs >= MAX_TURN_WAIT_MS) {
    return { action: "submit", reason: "wait_cap_reached" };
  }

  if (endsWithDelayPhrase(input.lastTranscript)) {
    return { action: "wait", reason: "delay_phrase" };
  }

  if (input.expectedResponse === "identify_from_options") {
    return { action: "wait", reason: "expects_identification" };
  }

  if (input.expectedResponse === "confirm") {
    return { action: "wait", reason: "expects_confirmation" };
  }

  return { action: "submit", reason: "silence" };
}

// ---------------------------------------------------------------------------
// Barge-in (AC-19)
// ---------------------------------------------------------------------------

export const BARGE_IN = {
  /** Continuous human voice must exceed this to stop playback. */
  voiceThresholdMs: 300,
  /** After stopping, playback must not restart within this window. */
  cooldownMs: 300,
} as const;

export interface PlaybackInterruptionInput {
  isPlaying: boolean;
  /** How long the learner has been speaking continuously. */
  continuousVoiceMs: number;
}

export type PlaybackInterruption =
  | { action: "stop"; cooldownMs: number }
  | { action: "ignore"; reason: "not_playing" | "voice_too_short" };

export function evaluatePlaybackInterruption(
  input: PlaybackInterruptionInput,
): PlaybackInterruption {
  if (!input.isPlaying) return { action: "ignore", reason: "not_playing" };
  if (input.continuousVoiceMs <= BARGE_IN.voiceThresholdMs) {
    return { action: "ignore", reason: "voice_too_short" };
  }
  return { action: "stop", cooldownMs: BARGE_IN.cooldownMs };
}

export interface ResumeInput {
  /** Time elapsed since playback was stopped by barge-in. */
  sinceInterruptionMs: number;
  /** Whether the interrupted script had finished before the stop. */
  scriptCompleted: boolean;
}

export type ResumeDecision =
  | { action: "resume" }
  | { action: "wait"; reason: "cooldown" }
  | { action: "none"; reason: "script_unfinished" };

/**
 * Whether playback may restart after a barge-in.
 *
 * An unfinished script is NEVER replayed: the learner interrupted precisely
 * because they did not want to hear it. A finished script only resumes after
 * the 300ms cooldown so the microphone has settled.
 */
export function decideResumeAfterInterruption(input: ResumeInput): ResumeDecision {
  if (!input.scriptCompleted) return { action: "none", reason: "script_unfinished" };
  if (input.sinceInterruptionMs < BARGE_IN.cooldownMs) {
    return { action: "wait", reason: "cooldown" };
  }
  return { action: "resume" };
}
