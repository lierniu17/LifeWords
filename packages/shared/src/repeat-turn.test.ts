import { describe, expect, it } from "vitest";
import { shouldLeaveIconGuided } from "./repeat-turn.ts";
import { MAX_TURN_WAIT_MS } from "./turn-taking.ts";

const inProgress = { sttFinal: false, learnerConfirmed: false, waitedMs: 0 };

describe("icon_guided exit — the repeat turn is over (AC-9 / AC-5)", () => {
  it("does not advance while the turn is still in progress", () => {
    expect(shouldLeaveIconGuided(inProgress)).toEqual({
      leave: false,
      reason: "turn_in_progress",
    });
  });

  it("does not advance one millisecond before the wait cap", () => {
    expect(shouldLeaveIconGuided({ ...inProgress, waitedMs: MAX_TURN_WAIT_MS - 1 })).toEqual({
      leave: false,
      reason: "turn_in_progress",
    });
  });

  it("leaves when STT produced a final result", () => {
    expect(shouldLeaveIconGuided({ ...inProgress, sttFinal: true })).toEqual({
      leave: true,
      reason: "stt_final",
    });
  });

  it("leaves when the learner confirms they finished reading", () => {
    expect(shouldLeaveIconGuided({ ...inProgress, learnerConfirmed: true })).toEqual({
      leave: true,
      reason: "learner_confirmed",
    });
  });

  it("leaves at the 15-second cap with no input", () => {
    expect(shouldLeaveIconGuided({ ...inProgress, waitedMs: MAX_TURN_WAIT_MS })).toEqual({
      leave: true,
      reason: "silence_timeout",
    });
  });

  it("treats every trigger as a turn end, ignoring what was said", () => {
    // The outcome shape has no correctness field on purpose: a perfect reading,
    // noise and silence are all just "the turn ended".
    const triggers = [
      { sttFinal: true, learnerConfirmed: false, waitedMs: 0 },
      { sttFinal: false, learnerConfirmed: true, waitedMs: 0 },
      { sttFinal: false, learnerConfirmed: false, waitedMs: MAX_TURN_WAIT_MS },
    ];
    for (const trigger of triggers) {
      expect(shouldLeaveIconGuided(trigger).leave).toBe(true);
    }
  });

  it("uses a deterministic precedence when triggers overlap", () => {
    expect(
      shouldLeaveIconGuided({
        sttFinal: true,
        learnerConfirmed: true,
        waitedMs: MAX_TURN_WAIT_MS,
      }),
    ).toEqual({ leave: true, reason: "learner_confirmed" });
  });
});
