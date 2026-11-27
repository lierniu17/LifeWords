// Derived views over the engine state. All pure; the page and modules read
// through these rather than reaching into content definitions themselves.

import {
  buildCandidates,
  buildTeachingUnit,
  distractorPoolFor,
  type GroupIndex,
  WORD_GROUPS,
  wordAt,
} from "@app/shared";
import type { SessionEngineState } from "./session-engine-types.ts";

export const GROUP_COUNT = WORD_GROUPS.length;

export function currentGroup(state: SessionEngineState) {
  return WORD_GROUPS.find((group) => group.group_index === state.groupIndex);
}

export function currentWord(state: SessionEngineState): string | null {
  return wordAt({ groupIndex: state.groupIndex, wordIndex: state.wordIndex })?.word ?? null;
}

export function currentUnit(state: SessionEngineState) {
  return buildTeachingUnit(
    state.sceneId,
    { groupIndex: state.groupIndex, wordIndex: state.wordIndex },
    state.stage,
  );
}

export function groupWordList(groupIndex: GroupIndex): string[] {
  const group = WORD_GROUPS.find((entry) => entry.group_index === groupIndex);
  return group ? group.words.map((entry) => entry.word) : [];
}

export function litWordsInGroup(state: SessionEngineState): string[] {
  return groupWordList(state.groupIndex).filter((word) => state.litWords.includes(word));
}

export function groupProgress(state: SessionEngineState): number {
  if (state.phase === "group_complete") return 1;
  const group = currentGroup(state);
  if (!group || group.words.length === 0) return 0;
  const stageIndex = state.stage === "icon_guided" ? 0 : state.stage === "text_priority" ? 1 : 2;
  const value = (state.wordIndex + stageIndex / 3) / group.words.length;
  return Math.min(1, Math.max(0, value));
}

export interface CandidateView {
  word: string;
  correct: boolean;
}

/**
 * The current four-option (or fallback two-option) set. Candidate generation is
 * always the shared function; the reducer only decides the count.
 */
export function candidateViews(state: SessionEngineState): CandidateView[] {
  const target = currentWord(state);
  if (!target) return [];
  const pool = distractorPoolFor(target);
  if (!pool) return [];

  const count: 2 | 4 = state.fallbackLevel === 2 || state.fallbackLevel === 3 ? 2 : 4;
  const set = buildCandidates(target, pool, {
    count,
    seed: state.groupIndex * 100 + state.wordIndex,
  });
  return set.options.map((option) => ({ word: option.word, correct: option.word === target }));
}

/**
 * The visible question line.
 *
 * AC-10: on the verification stages the target glyph must NEVER be written on
 * screen. The learner has to hold the sound and pick its shape; if the prompt
 * spelled the answer out, a reader could match shapes and a non-reader could
 * pattern-match the prompt instead of listening.
 */
export function displayPromptText(state: SessionEngineState): string {
  if (state.fallbackLevel === 1) return "没关系，我再念一遍，慢慢看。";
  if (state.fallbackLevel === 2) return "只剩两个了，慢慢看。";
  if (state.fallbackLevel === 3) return "看看图标，再认一认这个字。";
  if (state.stage === "text_priority") return "听一听，是哪一个。";
  if (state.stage === "real_interface") return "在真的手机界面上，找一找它。";
  return "看这个图标，跟我念。";
}

/**
 * The line the speaker says. It comes from the shared teaching unit, so it DOES
 * contain the target word — that is the only channel the target is allowed to
 * arrive on during verification.
 */
export function spokenPromptText(state: SessionEngineState): string {
  const unit = currentUnit(state);
  const script = unit?.agent_script.map((segment) => segment.text).join(" ") ?? "";
  const core = script.length > 0 ? script : "";
  // AC-UI-7: the fallback rung is a state change, so it needs a spoken
  // equivalent — not just the coloured hint strip. The rung line is prepended
  // to the teaching script; the rung is also in the visual FallbackHint.
  if (state.fallbackLevel > 0) {
    const rung = displayPromptText(state);
    return core.length > 0 ? `${rung} ${core}` : rung;
  }
  return core.length > 0 ? core : displayPromptText(state);
}

export function recapWord(state: SessionEngineState): string {
  return state.litWords[0] ?? currentWord(state) ?? "";
}

export function groupLitSummary(state: SessionEngineState): { words: string[]; lit: string[] } {
  const words = groupWordList(state.groupIndex);
  return { words, lit: words.filter((word) => state.litWords.includes(word)) };
}

/** The word shown in the per-word completion card. */
export function completedWord(state: SessionEngineState): string | null {
  return currentWord(state);
}

/** The next word's glyph, for "下个字是：喂". */
export function nextWordGlyph(state: SessionEngineState): string | null {
  const group = currentGroup(state);
  if (!group) return null;
  const next = group.words[state.wordIndex + 1];
  if (next) return next.word;
  const nextGroup = WORD_GROUPS.find(
    (entry) => entry.group_index === nextGroupFor(state.groupIndex),
  );
  return nextGroup?.words[0]?.word ?? null;
}

function nextGroupFor(groupIndex: GroupIndex): number {
  if (groupIndex === 1) return 2;
  if (groupIndex === 2) return 3;
  if (groupIndex === 3) return 4;
  return 0;
}

export function isGroupComplete(state: SessionEngineState): boolean {
  return state.phase === "group_complete";
}
