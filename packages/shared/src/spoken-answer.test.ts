import { describe, expect, it } from "vitest";
import { isExactSpokenAnswer, normalizeSpokenAnswer } from "./spoken-answer.ts";

describe("normalizeSpokenAnswer", () => {
  it.each([
    ["接", "接"],
    ["接。", "接"],
    [" 接 ", "接"],
    ["嗯，接", "接"],
    ["接啊", "接"],
    ["哦 接 ！", "接"],
    ["接、", "接"],
    ["ＡＢＣ！", "ABC"],
  ])("normalizes %s to %s", (input, expected) => {
    expect(normalizeSpokenAnswer(input)).toBe(expected);
  });
});

describe("isExactSpokenAnswer — exact whole-sentence match only", () => {
  it.each(["接", "接。", " 接 ", "嗯，接"])("accepts %s for 接", (transcript) => {
    expect(isExactSpokenAnswer(transcript, "接")).toBe(true);
  });

  it.each(["接电话", "接着", "街", ""])("rejects %s for 接", (transcript) => {
    expect(isExactSpokenAnswer(transcript, "接")).toBe(false);
  });

  it("rejects a sentence that merely contains the target", () => {
    expect(isExactSpokenAnswer("谁在接电话", "接")).toBe(false);
    expect(isExactSpokenAnswer("是谁打的", "谁")).toBe(false);
  });

  it("rejects a target that normalizes to empty", () => {
    expect(isExactSpokenAnswer("接", "。")).toBe(false);
  });
});
