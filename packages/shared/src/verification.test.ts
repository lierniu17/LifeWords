import { describe, expect, it } from "vitest";
import type { MasteryEvidence } from "./types.ts";
import {
  actionForBand,
  bandFromConfidence,
  CONFIDENCE_THRESHOLDS,
  evaluateClosingRepeat,
  evaluateRepeat,
  fallbackLevelForBand,
  isUnitVerified,
  isWordLit,
  LIT_LATENCY_MS,
  type LitJudgementInput,
  litWordsFromEvidence,
} from "./verification.ts";

describe("isUnitVerified — 2 consecutive correct, last one unprompted (AC-11)", () => {
  it("does not exit on one correct answer", () => {
    expect(isUnitVerified([])).toBe(false);
    expect(isUnitVerified([{ correct: true, had_fallback: false }])).toBe(false);
  });

  it("exits on two consecutive correct answers with no fallback on the last", () => {
    expect(
      isUnitVerified([
        { correct: true, had_fallback: false },
        { correct: true, had_fallback: false },
      ]),
    ).toBe(true);
  });

  it("allows the first of the pair to have used a fallback", () => {
    expect(
      isUnitVerified([
        { correct: true, had_fallback: true },
        { correct: true, had_fallback: false },
      ]),
    ).toBe(true);
  });

  it("does not exit when the last of the pair used a fallback", () => {
    expect(
      isUnitVerified([
        { correct: true, had_fallback: false },
        { correct: true, had_fallback: true },
      ]),
    ).toBe(false);
    expect(
      isUnitVerified([
        { correct: true, had_fallback: true },
        { correct: true, had_fallback: true },
      ]),
    ).toBe(false);
  });

  it("only looks at the last two attempts", () => {
    expect(
      isUnitVerified([
        { correct: false, had_fallback: false },
        { correct: true, had_fallback: false },
        { correct: true, had_fallback: false },
      ]),
    ).toBe(true);
  });

  it("breaks the streak on a wrong answer", () => {
    expect(
      isUnitVerified([
        { correct: true, had_fallback: false },
        { correct: false, had_fallback: false },
        { correct: true, had_fallback: false },
      ]),
    ).toBe(false);
  });

  it("goes back to false when a trailing wrong answer follows a passing pair", () => {
    expect(
      isUnitVerified([
        { correct: true, had_fallback: false },
        { correct: true, had_fallback: false },
        { correct: false, had_fallback: false },
      ]),
    ).toBe(false);
  });
});

describe("isWordLit — stage + correctness + no fallback + latency < 5000ms (AC-12)", () => {
  const attempt = (overrides: Partial<LitJudgementInput> = {}): LitJudgementInput => ({
    stage: "text_priority",
    correct: true,
    had_fallback: false,
    response_latency_ms: 1000,
    ...overrides,
  });

  it("lights at 4999ms", () => {
    expect(isWordLit(attempt({ response_latency_ms: 4999 }))).toBe(true);
  });

  it("does NOT light at exactly 5000ms (the rule is strictly less than)", () => {
    expect(isWordLit(attempt({ response_latency_ms: 5000 }))).toBe(false);
  });

  it("does NOT light at 5001ms", () => {
    expect(isWordLit(attempt({ response_latency_ms: 5001 }))).toBe(false);
  });

  it("rejects latency 0 only if another condition fails — 0ms itself is lit", () => {
    expect(isWordLit(attempt({ response_latency_ms: 0 }))).toBe(true);
  });

  it("lights in text_priority and real_interface, not in icon_guided or scene_priming", () => {
    expect(isWordLit(attempt({ stage: "text_priority" }))).toBe(true);
    expect(isWordLit(attempt({ stage: "real_interface" }))).toBe(true);
    expect(isWordLit(attempt({ stage: "icon_guided" }))).toBe(false);
    expect(isWordLit(attempt({ stage: "scene_priming" }))).toBe(false);
  });

  it("never lights a wrong answer", () => {
    expect(isWordLit(attempt({ correct: false }))).toBe(false);
  });

  it("never lights an answer that used a fallback", () => {
    expect(isWordLit(attempt({ had_fallback: true }))).toBe(false);
  });

  it("exposes 5000 as the named threshold", () => {
    expect(LIT_LATENCY_MS).toBe(5000);
  });
});

describe("litWordsFromEvidence — order preserved, duplicates collapsed", () => {
  const evidence = (overrides: Partial<MasteryEvidence>): MasteryEvidence => ({
    session_id: "s1",
    stage: "text_priority",
    word: "谁",
    correct: true,
    response_latency_ms: 1000,
    had_fallback: false,
    fallback_level: 0,
    timestamp: 1,
    ...overrides,
  });

  it("adds a word the first time it truly lights, and never twice", () => {
    expect(
      litWordsFromEvidence([
        evidence({ word: "谁" }),
        evidence({ word: "谁", response_latency_ms: 4999 }),
        evidence({ word: "妈", had_fallback: true }),
        evidence({ word: "家", stage: "icon_guided" }),
        evidence({ word: "家", stage: "real_interface" }),
      ]),
    ).toEqual(["谁", "家"]);
  });

  it("returns an empty list when nothing lit", () => {
    expect(litWordsFromEvidence([])).toEqual([]);
    expect(litWordsFromEvidence([evidence({ correct: false })])).toEqual([]);
  });
});

describe("bandFromConfidence — boundaries (AC-17)", () => {
  it("exports the placeholder thresholds", () => {
    expect(CONFIDENCE_THRESHOLDS).toEqual({ high: 0.85, medium: 0.6 });
  });

  it.each([
    [1, "high"],
    [0.8599, "high"],
    [0.85, "high"],
    [0.8499, "medium"],
    [0.849999, "medium"],
    [0.6, "medium"],
    [0.5999, "low"],
    [0, "low"],
    [-0.01, "low"],
  ])("%s -> %s", (confidence, band) => {
    expect(bandFromConfidence(confidence)).toBe(band);
  });

  it("treats non-finite confidence as low rather than guessing", () => {
    expect(bandFromConfidence(Number.NaN)).toBe("low");
    expect(bandFromConfidence(Number.POSITIVE_INFINITY)).toBe("low");
    expect(bandFromConfidence(Number.NEGATIVE_INFINITY)).toBe("low");
  });
});

describe("band actions — three bands, three paths (AC-17)", () => {
  it("maps high to proceed, medium to confirm, low to fallback options", () => {
    expect(actionForBand("high")).toBe("proceed");
    expect(actionForBand("medium")).toBe("confirm_repeat");
    expect(actionForBand("low")).toBe("fallback_options");
  });

  it("drops low confidence straight to rung 2", () => {
    expect(fallbackLevelForBand("low")).toBe(2);
    expect(fallbackLevelForBand("medium")).toBe(0);
    expect(fallbackLevelForBand("high")).toBe(0);
  });
});

describe("follow-repeat produces no evidence (AC-9)", () => {
  it.each([
    [{ transcript: "谁" }],
    [{ transcript: "随便乱说" }],
    [{ transcript: "" }],
    [{ transcript: "谁", confidence: 0.99 }],
    [{ transcript: "妈", confidence: 0.1 }],
    [{}],
  ])("input %j yields nothing", (input) => {
    const result = evaluateRepeat(input);
    expect(result).toEqual({
      evidence: null,
      fallbackTriggered: false,
      advancesStage: false,
      lit: false,
      confidenceBand: null,
    });
  });

  it("returns a frozen result so no caller can mutate a shared outcome", () => {
    expect(Object.isFrozen(evaluateRepeat({ transcript: "谁" }))).toBe(true);
  });
});

describe("closing repeat changes nothing (AC-21)", () => {
  it.each([
    [{ transcript: "谁" }],
    [{ transcript: "" }],
    [{ transcript: "不知道", confidence: 0.02 }],
    [{}],
  ])("input %j yields no evidence, no lit change, no summary change", (input) => {
    expect(evaluateClosingRepeat(input)).toEqual({
      evidence: null,
      fallbackTriggered: false,
      litWordsChanged: false,
      summaryChanged: false,
    });
  });

  it("does not disturb the lit set even when the transcript matches a lit word", () => {
    const before = ["谁", "妈"];
    const result = evaluateClosingRepeat({ transcript: "谁", confidence: 1 });
    expect(result.litWordsChanged).toBe(false);
    expect(before).toEqual(["谁", "妈"]);
  });
});
