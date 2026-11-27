// Capability verification, lit/struggling decisions and confidence bands.
//
// All pure lookups (ADR 0002). Nothing here reads a clock or a database; the
// caller supplies latency and timestamps so the same input always produces the
// same decision — and so every boundary can be enumerated in a fast node test.

import type { FallbackLevel, MasteryEvidence, TeachingStage } from "./types.ts";

/** PRD 13.4: unit exit = 2 consecutive correct, last one without fallback. */
export const VERIFICATION_RULES = {
  consecutiveCorrect: 2,
  lastAttemptWithoutFallback: true,
} as const;

/** PRD 13.4: lit latency is strictly less than 5000 ms. */
export const LIT_LATENCY_MS = 5000;

export interface VerificationAttempt {
  correct: boolean;
  had_fallback: boolean;
}

/**
 * Whether a teaching unit's verification is complete.
 *
 * Only the LAST TWO attempts matter: "连续 2 次选对" plus "最后一次未触发兜底".
 * The first of the pair may have used a fallback — the rule constrains the
 * final attempt, because that is the unprompted proof.
 */
export function isUnitVerified(attempts: readonly VerificationAttempt[]): boolean {
  if (attempts.length < VERIFICATION_RULES.consecutiveCorrect) return false;
  const last = attempts[attempts.length - 1];
  const previous = attempts[attempts.length - 2];
  if (!previous || !last) return false;
  return (
    previous.correct &&
    last.correct &&
    (!VERIFICATION_RULES.lastAttemptWithoutFallback || !last.had_fallback)
  );
}

export interface LitJudgementInput {
  stage: TeachingStage;
  correct: boolean;
  had_fallback: boolean;
  response_latency_ms: number;
}

/**
 * Whether one attempt lights a word (AC-12).
 *
 * Must be in text_priority or later (icon_guided is still prompted), correct,
 * unprompted, and faster than 5000 ms. 4999 lights; 5000 does not.
 */
export function isWordLit(attempt: LitJudgementInput): boolean {
  return (
    attempt.correct &&
    !attempt.had_fallback &&
    (attempt.stage === "text_priority" || attempt.stage === "real_interface") &&
    attempt.response_latency_ms < LIT_LATENCY_MS
  );
}

/** The distinct words lit by a set of evidence, in first-lit order. */
export function litWordsFromEvidence(
  evidence: readonly Pick<
    MasteryEvidence,
    "word" | "stage" | "correct" | "had_fallback" | "response_latency_ms"
  >[],
): string[] {
  const lit: string[] = [];
  for (const entry of evidence) {
    if (!lit.includes(entry.word) && isWordLit(entry)) lit.push(entry.word);
  }
  return lit;
}

// ---------------------------------------------------------------------------
// Confidence bands
// ---------------------------------------------------------------------------

/**
 * PLACEHOLDER values from PRD 13.2. They are estimates, not calibrated truth:
 * the real provider will shift the distribution and these numbers will move
 * without changing any code structure (spec risk one).
 *
 * high:   >= 0.85
 * medium: [0.60, 0.85)
 * low:    < 0.60, or a non-finite confidence
 */
export const CONFIDENCE_THRESHOLDS = {
  high: 0.85,
  medium: 0.6,
} as const;

export type ConfidenceBand = "high" | "medium" | "low";

export function bandFromConfidence(confidence: number): ConfidenceBand {
  if (!Number.isFinite(confidence)) return "low";
  if (confidence >= CONFIDENCE_THRESHOLDS.high) return "high";
  if (confidence >= CONFIDENCE_THRESHOLDS.medium) return "medium";
  return "low";
}

export type ConfidenceAction = "proceed" | "confirm_repeat" | "fallback_options";

/** AC-17: the three bands take three different paths. */
export function actionForBand(band: ConfidenceBand): ConfidenceAction {
  switch (band) {
    case "high":
      return "proceed";
    case "medium":
      return "confirm_repeat";
    case "low":
      return "fallback_options";
  }
}

/** Low confidence drops straight to rung 2, not rung 1 (AC-17). */
export function fallbackLevelForBand(band: ConfidenceBand): FallbackLevel | 0 {
  return band === "low" ? 2 : 0;
}

// ---------------------------------------------------------------------------
// Repeat paths produce NOTHING
// ---------------------------------------------------------------------------

export interface RepeatInput {
  transcript?: string;
  confidence?: number;
}

export interface RepeatEvaluation {
  readonly evidence: null;
  readonly fallbackTriggered: false;
  readonly advancesStage: false;
  readonly lit: false;
  readonly confidenceBand: null;
}

const REPEAT_OUTCOME: RepeatEvaluation = Object.freeze({
  evidence: null,
  fallbackTriggered: false,
  advancesStage: false,
  lit: false,
  confidenceBand: null,
});

/**
 * Follow-repeat during icon_guided (AC-9).
 *
 * Whatever the STT heard — a perfect reading, silence, noise — the result is
 * the same: no evidence, no fallback, no stage change, no lighting. Repeat is
 * for building the sound/shape/meaning link, never for judging.
 */
export function evaluateRepeat(_input: RepeatInput = {}): RepeatEvaluation {
  return REPEAT_OUTCOME;
}

export interface ClosingRepeatInput {
  transcript?: string;
  confidence?: number;
}

export interface ClosingRepeatEvaluation {
  readonly evidence: null;
  readonly fallbackTriggered: false;
  readonly litWordsChanged: false;
  readonly summaryChanged: false;
}

const CLOSING_REPEAT_OUTCOME: ClosingRepeatEvaluation = Object.freeze({
  evidence: null,
  fallbackTriggered: false,
  litWordsChanged: false,
  summaryChanged: false,
});

/**
 * The closing repeat at session end (AC-21). Same guarantee as follow-repeat,
 * expressed separately because its consequence (the summary's lit set) is
 * different and a future refactor must not merge the two casually.
 */
export function evaluateClosingRepeat(_input: ClosingRepeatInput = {}): ClosingRepeatEvaluation {
  return CLOSING_REPEAT_OUTCOME;
}
