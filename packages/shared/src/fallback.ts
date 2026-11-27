// The fallback ladder — three rungs, each one genuinely easier (AC-15/AC-16).
//
// The rungs are cumulative on purpose: rung 2 keeps rung 1's slow re-read and
// enlarged line, and adds fewer choices; rung 3 keeps both and brings the icon
// back while still showing two candidates. "Strictly decreasing difficulty" is
// therefore visible as a monotone table, not as prose.
//
// Rung 3 is still a VERIFICATION attempt. It must not force the lesson back to
// icon_guided: that would let a word loop between teach and verify forever, and
// the spec's "rung 3 still fails -> struggling word" needs an attempt to fail.
//
// The ladder only ever moves forward on ONE word. When rung 3 fails, the word
// is marked struggling and the group continues — one word must never block a
// group (AC-16).

import type { FallbackLevel, FallbackLevelOrNone, TeachingStage } from "./types.ts";

export interface FallbackPresentation {
  level: FallbackLevel;
  /** Re-read the prompt slowly. */
  slowRepeat: boolean;
  /** Enlarge the line that contains the target word. */
  emphasizeTargetLine: boolean;
  /** How many candidates the selection shows; 0 means "not a selection step". */
  candidateCount: 0 | 2 | 4;
  /** Highlight where the target sits among the candidates. */
  highlightTargetPosition: boolean;
  /** Bring the icon back (rung 3 returns to the icon_guided presentation). */
  iconsVisible: boolean;
  /** The stage this rung forces the presentation back to, if any. */
  forcedStage: TeachingStage | null;
}

export const FALLBACK_PRESENTATIONS: Readonly<Record<FallbackLevel, FallbackPresentation>> = {
  1: {
    level: 1,
    slowRepeat: true,
    emphasizeTargetLine: true,
    candidateCount: 4,
    highlightTargetPosition: false,
    iconsVisible: false,
    forcedStage: null,
  },
  2: {
    level: 2,
    slowRepeat: true,
    emphasizeTargetLine: true,
    candidateCount: 2,
    highlightTargetPosition: true,
    iconsVisible: false,
    forcedStage: null,
  },
  3: {
    level: 3,
    slowRepeat: true,
    emphasizeTargetLine: true,
    // Still a verification attempt, not a re-teach: two candidates remain and
    // the icon returns as a hint. Going back to icon_guided would make the
    // ladder loop forever (teach -> verify -> fail -> teach) and leave no
    // attempt to mark as exhausted.
    candidateCount: 2,
    highlightTargetPosition: true,
    iconsVisible: true,
    forcedStage: null,
  },
};

export function fallbackPresentation(level: FallbackLevel): FallbackPresentation {
  return FALLBACK_PRESENTATIONS[level];
}

/** 0 -> 1 -> 2 -> 3 -> null (the ladder is exhausted). */
export function nextFallbackLevel(current: FallbackLevelOrNone): FallbackLevel | null {
  if (current === 0) return 1;
  if (current === 1) return 2;
  if (current === 2) return 3;
  return null;
}

export type FallbackResolution =
  | { action: "prompt"; level: FallbackLevel; presentation: FallbackPresentation }
  | {
      action: "mark_struggling";
      reason: "ladder_exhausted";
      lastLevel: FallbackLevel;
      /** The ladder never blocks a group: move on to the next word. */
      continueWith: "next_word";
    };

/**
 * What to do after another failed attempt on the current word.
 *
 * `current` is the rung that was just active when it failed (0 = no fallback
 * yet). This function only moves the ladder; the caller records the evidence
 * and, when exhausted, moves to the next word.
 */
export function resolveFallback(current: FallbackLevelOrNone): FallbackResolution {
  const next = nextFallbackLevel(current);
  if (next === null) {
    return {
      action: "mark_struggling",
      reason: "ladder_exhausted",
      lastLevel: 3,
      continueWith: "next_word",
    };
  }
  return { action: "prompt", level: next, presentation: fallbackPresentation(next) };
}

/**
 * A word is struggling once the same word has triggered the fallback twice
 * (PRD 13.4). This is intentionally the same threshold that makes an exhausted
 * ladder (3 rungs) mark the word, so the two paths cannot disagree.
 */
export const STRUGGLING_FALLBACK_THRESHOLD = 2;

export function isStrugglingWord(fallbackCount: number): boolean {
  return fallbackCount >= STRUGGLING_FALLBACK_THRESHOLD;
}

/** Count only fallback-bearing attempts, so callers need not pre-filter. */
export function countFallbacks(attempts: readonly { had_fallback: boolean }[]): number {
  return attempts.reduce((total, attempt) => total + (attempt.had_fallback ? 1 : 0), 0);
}

/**
 * The struggling rule is per WORD, not per session: two fallbacks on 接 do not
 * make 妈 struggling. This helper keeps that filter in the pure layer instead
 * of asking every caller to re-implement it.
 */
export function fallbackCountForWord(
  attempts: readonly { word: string; had_fallback: boolean }[],
  word: string,
): number {
  return countFallbacks(attempts.filter((attempt) => attempt.word === word));
}
