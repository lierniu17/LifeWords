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

export function promptText(state: SessionEngineState): string {
  const target = currentWord(state) ?? "";
  if (state.fallbackLevel === 1) return "没关系，我再念一遍，慢慢看。";
  if (state.fallbackLevel === 2) return "只剩两个了，慢慢看。";
  if (state.fallbackLevel === 3) return "看看图标，再认一认这个字。";
  if (state.stage === "text_priority") return `听好，把「${target}」选出来。`;
  if (state.stage === "real_interface") return `在真的手机界面上，找到「${target}」。`;
  return `看这个图标，这就是「${target}」字。跟我念：${target}。`;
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
