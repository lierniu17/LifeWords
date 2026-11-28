import { describe, expect, it } from "vitest";
import {
  buildSessionSummary,
  inferEmotionalSignal,
  strugglingWordsFromEvidence,
} from "./summary.ts";
import type { MasteryEvidence } from "./types.ts";

function evidence(word: string, hadFallback: boolean): MasteryEvidence {
  return {
    session_id: "s1",
    stage: "text_priority",
    word,
    correct: true,
    response_latency_ms: 900,
    had_fallback: hadFallback,
    fallback_level: hadFallback ? 1 : 0,
    timestamp: 1,
  };
}

describe("inferEmotionalSignal (AC-27)", () => {
  it("treats an explicit request to stop as tired, even if the session completed", () => {
    expect(
      inferEmotionalSignal({
        silenceTimeouts: 0,
        completed: true,
        endedEarly: false,
        explicitFatigue: true,
      }),
    ).toBe("tired");
  });

  it("treats an early exit as tired", () => {
    expect(
      inferEmotionalSignal({
        silenceTimeouts: 0,
        completed: false,
        endedEarly: true,
        explicitFatigue: false,
      }),
    ).toBe("tired");
  });

  it("treats three silence timeouts as frustrated", () => {
    expect(
      inferEmotionalSignal({
        silenceTimeouts: 3,
        completed: false,
        endedEarly: false,
        explicitFatigue: false,
      }),
    ).toBe("frustrated");
  });

  it("does not call two silence timeouts frustrated", () => {
    expect(
      inferEmotionalSignal({
        silenceTimeouts: 2,
        completed: true,
        endedEarly: false,
        explicitFatigue: false,
      }),
    ).toBe("engaged");
  });

  it("falls back to neutral when nothing was observed", () => {
    expect(
      inferEmotionalSignal({
        silenceTimeouts: 0,
        completed: false,
        endedEarly: false,
        explicitFatigue: false,
      }),
    ).toBe("neutral");
  });
});

describe("session summary construction (AC-27)", () => {
  it("marks a word struggling after two fallbacks on that word only", () => {
    const entries = [
      evidence("接", true),
      evidence("接", true),
      evidence("喂", true),
      evidence("听", false),
    ];
    expect(strugglingWordsFromEvidence(entries)).toEqual(["接"]);
  });

  it("builds the append-only summary with an always-empty mastery array", () => {
    const entries = [evidence("谁", true), evidence("谁", true), evidence("妈", false)];
    const summary = buildSessionSummary({
      session_id: "s1",
      date: 1_700_000_000_000,
      scene_id: "phone_call_incoming",
      evidence: entries,
      user_choice: "completed",
      emotional_signal: "engaged",
    });

    expect(summary).toEqual({
      session_id: "s1",
      date: 1_700_000_000_000,
      visited_scenes: ["phone_call_incoming"],
      struggling_words: ["谁"],
      fallback_count: 2,
      user_choice: "completed",
      emotional_signal: "engaged",
      words_mastered: [],
    });
  });
});
