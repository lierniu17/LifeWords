import { describe, expect, it } from "vitest";
import {
  countFallbacks,
  FALLBACK_PRESENTATIONS,
  fallbackCountForWord,
  fallbackPresentation,
  isStrugglingWord,
  nextFallbackLevel,
  resolveFallback,
  STRUGGLING_FALLBACK_THRESHOLD,
} from "./fallback.ts";
import type { FallbackLevel } from "./types.ts";

describe("nextFallbackLevel — the ladder only moves forward", () => {
  it("maps 0/1/2 to the next rung and 3 to exhausted", () => {
    expect(nextFallbackLevel(0)).toBe(1);
    expect(nextFallbackLevel(1)).toBe(2);
    expect(nextFallbackLevel(2)).toBe(3);
    expect(nextFallbackLevel(3)).toBeNull();
  });
});

describe("fallbackPresentation — three rungs, strictly less difficult (AC-15)", () => {
  it("rung 1 re-reads slowly and enlarges the line, keeping 4 candidates", () => {
    expect(fallbackPresentation(1)).toEqual({
      level: 1,
      slowRepeat: true,
      emphasizeTargetLine: true,
      candidateCount: 4,
      highlightTargetPosition: false,
      iconsVisible: false,
      forcedStage: null,
    });
  });

  it("rung 2 keeps those aids and cuts candidates from 4 to 2, highlighting the position", () => {
    expect(fallbackPresentation(2)).toEqual({
      level: 2,
      slowRepeat: true,
      emphasizeTargetLine: true,
      candidateCount: 2,
      highlightTargetPosition: true,
      iconsVisible: false,
      forcedStage: null,
    });
  });

  it("rung 3 brings the icon back but stays a verification attempt: two candidates, no stage rollback", () => {
    expect(fallbackPresentation(3)).toEqual({
      level: 3,
      slowRepeat: true,
      emphasizeTargetLine: true,
      candidateCount: 2,
      highlightTargetPosition: true,
      iconsVisible: true,
      forcedStage: null,
    });
  });

  it("rung 3 keeps exactly two candidates and shows the icon (wireframe S4(3))", () => {
    expect(fallbackPresentation(3).candidateCount).toBe(2);
    expect(fallbackPresentation(3).iconsVisible).toBe(true);
  });

  it("is monotone: candidates never increase, icons never disappear", () => {
    const levels: FallbackLevel[] = [1, 2, 3];
    const counts = levels.map((level) => FALLBACK_PRESENTATIONS[level].candidateCount);
    const icons = levels.map((level) => Number(FALLBACK_PRESENTATIONS[level].iconsVisible));

    for (let i = 1; i < counts.length; i++) {
      expect(counts[i]).toBeLessThanOrEqual(counts[i - 1]);
      expect(icons[i]).toBeGreaterThanOrEqual(icons[i - 1]);
    }
    // Every rung genuinely removes at least one source of difficulty.
    expect(counts[0]).toBeGreaterThan(counts[1]);
    expect(icons[2]).toBe(1);
    expect(icons[1]).toBe(0);
  });
});

describe("resolveFallback — progression stays on one word, then marks it struggling (AC-16)", () => {
  it("prompts rung 1 from no fallback, then 2, then 3", () => {
    expect(resolveFallback(0)).toMatchObject({ action: "prompt", level: 1 });
    expect(resolveFallback(1)).toMatchObject({ action: "prompt", level: 2 });
    expect(resolveFallback(2)).toMatchObject({ action: "prompt", level: 3 });
  });

  it("marks the word struggling when rung 3 fails, rather than looping", () => {
    expect(resolveFallback(3)).toEqual({
      action: "mark_struggling",
      reason: "ladder_exhausted",
      lastLevel: 3,
      continueWith: "next_word",
    });
  });

  it("never returns mark_struggling before the ladder is exhausted", () => {
    for (const current of [0, 1, 2] as const) {
      expect(resolveFallback(current).action).toBe("prompt");
    }
  });
});

describe("struggling words (PRD 13.4: same word fallback >= 2)", () => {
  it("uses 2 as the threshold", () => {
    expect(STRUGGLING_FALLBACK_THRESHOLD).toBe(2);
    expect(isStrugglingWord(0)).toBe(false);
    expect(isStrugglingWord(1)).toBe(false);
    expect(isStrugglingWord(2)).toBe(true);
    expect(isStrugglingWord(3)).toBe(true);
    expect(isStrugglingWord(99)).toBe(true);
  });

  it("counts only fallback-bearing attempts", () => {
    expect(countFallbacks([])).toBe(0);
    expect(countFallbacks([{ had_fallback: false }])).toBe(0);
    expect(
      countFallbacks([{ had_fallback: true }, { had_fallback: false }, { had_fallback: true }]),
    ).toBe(2);
  });

  it("counts per word, so another word's fallbacks cannot mark this one", () => {
    const attempts = [
      { word: "接", had_fallback: true },
      { word: "妈", had_fallback: true },
      { word: "接", had_fallback: false },
      { word: "接", had_fallback: true },
    ];

    expect(fallbackCountForWord(attempts, "接")).toBe(2);
    expect(isStrugglingWord(fallbackCountForWord(attempts, "接"))).toBe(true);
    expect(fallbackCountForWord(attempts, "妈")).toBe(1);
    expect(isStrugglingWord(fallbackCountForWord(attempts, "妈"))).toBe(false);
    expect(fallbackCountForWord(attempts, "家")).toBe(0);
  });
});
