import { describe, expect, it } from "vitest";
import {
  BARGE_IN,
  containsDelayPhrase,
  DELAY_PHRASES,
  decideResumeAfterInterruption,
  decideTurnEnd,
  endsWithDelayPhrase,
  evaluatePlaybackInterruption,
  MAX_TURN_WAIT_MS,
} from "./turn-taking.ts";
import type { ExpectedResponse } from "./types.ts";

describe("endsWithDelayPhrase (AC-18)", () => {
  it.each(DELAY_PHRASES)("recognises %s", (phrase) => {
    expect(endsWithDelayPhrase(phrase)).toBe(true);
  });

  it("ignores surrounding whitespace and trailing punctuation", () => {
    expect(endsWithDelayPhrase("  等一下。 ")).toBe(true);
    expect(endsWithDelayPhrase("我看看！")).toBe(true);
    expect(endsWithDelayPhrase("让我想想，")).toBe(true);
    expect(endsWithDelayPhrase("稍等……")).toBe(true);
  });

  it("only matches at the end, not in the middle", () => {
    expect(endsWithDelayPhrase("等一下我看看")).toBe(true);
    expect(endsWithDelayPhrase("等一下我知道了")).toBe(false);
  });

  it("does not match ordinary speech", () => {
    expect(endsWithDelayPhrase("")).toBe(false);
    expect(endsWithDelayPhrase("我知道")).toBe(false);
    expect(endsWithDelayPhrase("这是谁")).toBe(false);
  });
});

describe("containsDelayPhrase (voice commands)", () => {
  it("matches a hold-on phrase anywhere in the utterance", () => {
    expect(containsDelayPhrase("等一下，再听一遍")).toBe(true);
    expect(containsDelayPhrase("嗯，我看看。")).toBe(true);
  });

  it("ignores ordinary speech and empty input", () => {
    expect(containsDelayPhrase("再听一遍")).toBe(false);
    expect(containsDelayPhrase("")).toBe(false);
  });
});

describe("decideTurnEnd — keep waiting after silence (AC-18)", () => {
  const base = {
    silenceDetected: true,
    lastTranscript: "",
    expectedResponse: "free_speech" as ExpectedResponse["type"],
    waitedMs: 0,
  };

  it("waits while the VAD has not reported silence, regardless of context", () => {
    expect(
      decideTurnEnd({
        ...base,
        silenceDetected: false,
        lastTranscript: "等一下",
        waitedMs: MAX_TURN_WAIT_MS,
      }),
    ).toEqual({ action: "wait", reason: "silence_not_detected" });
  });

  it("waits when the last transcript ends with a delay phrase", () => {
    expect(decideTurnEnd({ ...base, lastTranscript: "等一下" })).toEqual({
      action: "wait",
      reason: "delay_phrase",
    });
  });

  it("waits while the unit expects identification from options", () => {
    expect(decideTurnEnd({ ...base, expectedResponse: "identify_from_options" })).toEqual({
      action: "wait",
      reason: "expects_identification",
    });
  });

  it("waits while the unit expects confirmation", () => {
    expect(decideTurnEnd({ ...base, expectedResponse: "confirm" })).toEqual({
      action: "wait",
      reason: "expects_confirmation",
    });
  });

  it("submits on plain silence when the response type has no waiting rule", () => {
    expect(decideTurnEnd({ ...base, expectedResponse: "repeat_word" })).toEqual({
      action: "submit",
      reason: "silence",
    });
    expect(decideTurnEnd({ ...base, expectedResponse: "free_speech" })).toEqual({
      action: "submit",
      reason: "silence",
    });
  });

  it("prefers the delay phrase over the expected-response rule", () => {
    expect(
      decideTurnEnd({
        ...base,
        lastTranscript: "我看看",
        expectedResponse: "identify_from_options",
      }),
    ).toEqual({ action: "wait", reason: "delay_phrase" });
  });
});

describe("decideTurnEnd — the 15 second cap wins (AC-18)", () => {
  const trigger = {
    silenceDetected: true,
    lastTranscript: "等一下",
    expectedResponse: "identify_from_options" as ExpectedResponse["type"],
  };

  it("still waits at 14999ms", () => {
    expect(decideTurnEnd({ ...trigger, waitedMs: 14_999 })).toEqual({
      action: "wait",
      reason: "delay_phrase",
    });
  });

  it("submits at exactly 15000ms even after a delay phrase", () => {
    expect(decideTurnEnd({ ...trigger, waitedMs: 15_000 })).toEqual({
      action: "submit",
      reason: "wait_cap_reached",
    });
  });

  it("submits at 15001ms", () => {
    expect(decideTurnEnd({ ...trigger, waitedMs: 15_001 })).toEqual({
      action: "submit",
      reason: "wait_cap_reached",
    });
  });

  it("exposes 15000 as the named cap", () => {
    expect(MAX_TURN_WAIT_MS).toBe(15_000);
  });
});

describe("evaluatePlaybackInterruption — voice > 300ms stops playback (AC-19)", () => {
  it("exposes the 300ms thresholds", () => {
    expect(BARGE_IN).toEqual({ voiceThresholdMs: 300, cooldownMs: 300 });
  });

  it("ignores anything when nothing is playing", () => {
    expect(evaluatePlaybackInterruption({ isPlaying: false, continuousVoiceMs: 10_000 })).toEqual({
      action: "ignore",
      reason: "not_playing",
    });
  });

  it.each([0, 1, 299, 300])("does not stop at %sms (rule is strictly greater)", (ms) => {
    expect(evaluatePlaybackInterruption({ isPlaying: true, continuousVoiceMs: ms })).toEqual({
      action: "ignore",
      reason: "voice_too_short",
    });
  });

  it.each([301, 302, 1000])("stops at %sms and reports the cooldown", (ms) => {
    expect(evaluatePlaybackInterruption({ isPlaying: true, continuousVoiceMs: ms })).toEqual({
      action: "stop",
      cooldownMs: 300,
    });
  });
});

describe("decideResumeAfterInterruption — cooldown 300ms, unfinished never replays (AC-19)", () => {
  it("never restarts an unfinished script", () => {
    expect(
      decideResumeAfterInterruption({ sinceInterruptionMs: 10_000, scriptCompleted: false }),
    ).toEqual({ action: "none", reason: "script_unfinished" });
  });

  it("waits inside the 300ms cooldown", () => {
    expect(
      decideResumeAfterInterruption({ sinceInterruptionMs: 0, scriptCompleted: true }),
    ).toEqual({
      action: "wait",
      reason: "cooldown",
    });
    expect(
      decideResumeAfterInterruption({ sinceInterruptionMs: 299, scriptCompleted: true }),
    ).toEqual({ action: "wait", reason: "cooldown" });
  });

  it.each([300, 301, 1000])("resumes a finished script after %sms", (ms) => {
    expect(
      decideResumeAfterInterruption({ sinceInterruptionMs: ms, scriptCompleted: true }),
    ).toEqual({ action: "resume" });
  });
});
