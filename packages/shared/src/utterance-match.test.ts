import { describe, expect, it } from "vitest";
import { actionForBand, bandFromUtterance, fallbackLevelForBand } from "./utterance-match.ts";

const base = { expected: ["打电话"], consecutiveMisses: 0 };

describe("bandFromUtterance (AC-17)", () => {
  it.each(["打电话", "打电话。", " 嗯，打电话 "])("%j matches an expected phrase -> high", (t) => {
    expect(bandFromUtterance({ ...base, transcript: t })).toBe("high");
  });

  // Real misrecognitions from the 2026-11-30 provider probe. They scored
  // 0.793–0.859, so a score threshold could not tell them from correct ones.
  it.each([
    ["喂妈", "对吗"],
    ["打电话", "小殿下"],
    ["我不认识这个字", "这个是"],
    ["我不认识这个字", "我国历史这个字"],
    ["我不认识这个字", "使这个"],
    ["接", "七"],
    ["回家", "明天"],
    ["回家", "一家"],
  ])("%s misheard as %s is never high", (said, transcript) => {
    expect(bandFromUtterance({ expected: [said], consecutiveMisses: 0, transcript })).toBe(
      "medium",
    );
  });

  it("does not accept a phrase that merely contains the expected one", () => {
    expect(bandFromUtterance({ ...base, transcript: "我不打电话" })).toBe("medium");
  });

  it.each(["", "   ", "。", "嗯"])("%j carries no words -> low", (transcript) => {
    expect(bandFromUtterance({ ...base, transcript })).toBe("low");
  });

  it.each([
    [0, "medium"],
    [1, "low"],
    [2, "low"],
  ])("a miss after %i earlier misses -> %s", (consecutiveMisses, band) => {
    expect(bandFromUtterance({ ...base, consecutiveMisses, transcript: "小殿下" })).toBe(band);
  });

  it("a match is high however many misses came before", () => {
    expect(bandFromUtterance({ ...base, consecutiveMisses: 5, transcript: "打电话" })).toBe("high");
  });

  it.each(["认识", "不认识"])("%s has an opposite one dropped syllable away -> medium", (t) => {
    const expected = ["认识", "不认识"];
    expect(bandFromUtterance({ expected, consecutiveMisses: 0, transcript: t })).toBe("medium");
    // A repeat of an opposable phrase is a match, not a miss.
    expect(bandFromUtterance({ expected, consecutiveMisses: 3, transcript: t })).toBe("medium");
  });

  it("matches nothing when nothing is expected", () => {
    expect(bandFromUtterance({ expected: [], consecutiveMisses: 0, transcript: "接" })).toBe(
      "medium",
    );
  });
});

describe("three bands, three paths (AC-17)", () => {
  it("maps bands to actions", () => {
    expect(actionForBand("high")).toBe("proceed");
    expect(actionForBand("medium")).toBe("confirm_repeat");
    expect(actionForBand("low")).toBe("fallback_options");
  });

  it.each([
    ["low", 0, 2],
    ["low", 1, 2],
    ["low", 2, 2],
    ["low", 3, 3],
    ["medium", 1, 1],
    ["high", 0, 0],
  ] as const)("%s at rung %i -> rung %i, never easier to harder", (band, current, next) => {
    expect(fallbackLevelForBand(band, current)).toBe(next);
  });
});
