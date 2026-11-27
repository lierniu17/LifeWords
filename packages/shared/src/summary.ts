// Session-summary construction — pure, so the rules that fill in
// `struggling_words`, `fallback_count` and `emotional_signal` are testable
// without a database (AC-27).
//
// Phase 1 never claims mastery, so `words_mastered` is ALWAYS []. This is not
// an omission: one session of evidence cannot establish cross-session mastery
// (CONTEXT.md "掌握"), and a summary that said otherwise would poison phase 2.

import { countFallbacks, fallbackCountForWord, isStrugglingWord } from "./fallback.ts";
import type { EmotionalSignal, MasteryEvidence, SessionSummary, UserChoiceKind } from "./types.ts";

export interface EmotionalSignalInput {
  /** PRD 13.3: three consecutive silence timeouts count as frustrated. */
  silenceTimeouts: number;
  /** The learner reached the end of the session. */
  completed: boolean;
  /** The learner asked to stop before the end. */
  endedEarly: boolean;
  /** The learner explicitly said they were tired ("累了", "不学了"). */
  explicitFatigue: boolean;
}

/**
 * Order matters and is deliberate:
 *
 *   1. An explicit "I'm tired" (or walking away early) outranks everything —
 *      the learner told us, so we do not second-guess it with a counter.
 *   2. Three silence timeouts (PRD 13.3) mean frustration.
 *   3. A completed session means engaged; anything else is neutral.
 */
export function inferEmotionalSignal(input: EmotionalSignalInput): EmotionalSignal {
  if (input.explicitFatigue || input.endedEarly) return "tired";
  if (input.silenceTimeouts >= 3) return "frustrated";
  if (input.completed) return "engaged";
  return "neutral";
}

/** Distinct struggling words, in first-appearance order (PRD 13.4). */
export function strugglingWordsFromEvidence(
  evidence: readonly Pick<MasteryEvidence, "word" | "had_fallback">[],
): string[] {
  const words: string[] = [];
  for (const entry of evidence) {
    if (words.includes(entry.word)) continue;
    if (isStrugglingWord(fallbackCountForWord(evidence, entry.word))) words.push(entry.word);
  }
  return words;
}

export interface BuildSessionSummaryInput {
  session_id: string;
  /** epoch ms at session end */
  date: number;
  scene_id: string;
  evidence: readonly Pick<MasteryEvidence, "word" | "had_fallback">[];
  user_choice: UserChoiceKind;
  emotional_signal: EmotionalSignal;
}

/** Assemble the append-only summary row. `words_mastered` is always empty. */
export function buildSessionSummary(input: BuildSessionSummaryInput): SessionSummary {
  return {
    session_id: input.session_id,
    date: input.date,
    visited_scenes: [input.scene_id],
    struggling_words: strugglingWordsFromEvidence(input.evidence),
    fallback_count: countFallbacks(input.evidence),
    user_choice: input.user_choice,
    emotional_signal: input.emotional_signal,
    words_mastered: [],
  };
}
