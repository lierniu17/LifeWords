// What to do with what the learner said (AC-17).
//
// The band comes from WHAT was heard, never from the provider's confidence. The
// 2026-11-30 probe of Aliyun ISI showed why: right answers scored 0.828–0.877
// and wrong ones 0.793–0.859, so no threshold separates them. Confidence is
// telemetry only, which also means changing provider needs no recalibration.

import { normalizeSpokenAnswer } from "./spoken-answer.ts";
import type { FallbackLevelOrNone } from "./types.ts";

export type UtteranceBand = "high" | "medium" | "low";

export interface UtteranceInput {
  transcript: string;
  /** The phrases that make sense as an answer right now. */
  expected: readonly string[];
  /** Misses since the last match, selection or fallback on this prompt. */
  consecutiveMisses: number;
}

const NEGATION = /[不没]/gu;

/**
 * Two expected phrases that differ only by a negation (认识 / 不认识) are one
 * dropped syllable apart, so hearing either is not safe to act on directly.
 */
function hasOpposite(phrase: string, expected: readonly string[]): boolean {
  const core = phrase.replace(NEGATION, "");
  return expected.some((other) => other !== phrase && other.replace(NEGATION, "") === core);
}

/**
 * high:   the whole utterance is an expected phrase
 * medium: a first miss, or a match whose opposite is also expected
 * low:    nothing was said, or a second miss in a row
 */
export function bandFromUtterance(input: UtteranceInput): UtteranceBand {
  const heard = normalizeSpokenAnswer(input.transcript);
  if (heard.length === 0) return "low";

  const expected = input.expected.map(normalizeSpokenAnswer);
  if (expected.includes(heard)) return hasOpposite(heard, expected) ? "medium" : "high";

  return input.consecutiveMisses >= 1 ? "low" : "medium";
}

export type UtteranceAction = "proceed" | "confirm_repeat" | "fallback_options";

/** AC-17: the three bands take three different paths. */
export function actionForBand(band: UtteranceBand): UtteranceAction {
  switch (band) {
    case "high":
      return "proceed";
    case "medium":
      return "confirm_repeat";
    case "low":
      return "fallback_options";
  }
}

/**
 * Low skips rung 1. It never moves the learner back to a harder rung: someone
 * already on rung 3 stays there.
 */
export function fallbackLevelForBand(
  band: UtteranceBand,
  current: FallbackLevelOrNone,
): FallbackLevelOrNone {
  if (band !== "low") return current;
  return current === 3 ? 3 : 2;
}
