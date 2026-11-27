import { describe, expect, it } from "vitest";
import { estimateSpeechMs, SPEECH_MAX_MS, SPEECH_MIN_MS, SPEECH_MS_PER_CHAR } from "./playback.ts";

describe("AC-3 priming playback timing", () => {
  it("scales with the number of characters between the bounds", () => {
    const text = "听，电话响了。有人打电话找你。";
    expect(estimateSpeechMs(text)).toBe(Array.from(text).length * SPEECH_MS_PER_CHAR);
  });

  it("never returns zero, so an empty line cannot skip the priming order", () => {
    expect(estimateSpeechMs("")).toBe(SPEECH_MIN_MS);
    expect(estimateSpeechMs("好")).toBe(SPEECH_MIN_MS);
  });

  it("caps a long line so it cannot stall the session", () => {
    expect(estimateSpeechMs("字".repeat(200))).toBe(SPEECH_MAX_MS);
  });
});
