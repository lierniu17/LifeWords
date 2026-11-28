import { describe, expect, it } from "vitest";
import {
  assessSceneIntentAttempt,
  assessSessionDuration,
  assessSessionStart,
  assessSessionTurns,
  RATE_LIMIT_MESSAGES,
  RATE_LIMITS,
} from "./limits.ts";

describe("rate limits — concurrent and daily session counts (AC-28)", () => {
  const withinAll = { learnerActive: 0, learnerToday: 0, ipActive: 0, ipToday: 0 };

  it("allows the first session of the day", () => {
    expect(assessSessionStart(withinAll)).toEqual({ allowed: true });
  });

  it("denies a learner's second concurrent session", () => {
    const decision = assessSessionStart({ ...withinAll, learnerActive: 1 });
    expect(decision).toEqual({
      allowed: false,
      dimension: "learner_concurrent_sessions",
      message: RATE_LIMIT_MESSAGES.learner_concurrent_sessions,
    });
  });

  it("denies the session after the learner's daily allowance is used", () => {
    const decision = assessSessionStart({
      ...withinAll,
      learnerToday: RATE_LIMITS.learnerDailySessions,
    });
    expect(decision.allowed).toBe(false);
    if (!decision.allowed) expect(decision.dimension).toBe("learner_daily_sessions");
  });

  it("still allows the learner at one below the daily allowance", () => {
    expect(
      assessSessionStart({
        ...withinAll,
        learnerToday: RATE_LIMITS.learnerDailySessions - 1,
      }).allowed,
    ).toBe(true);
  });

  it("denies a sixth concurrent session from one IP", () => {
    const decision = assessSessionStart({
      ...withinAll,
      ipActive: RATE_LIMITS.ipConcurrentSessions,
    });
    expect(decision.allowed).toBe(false);
    if (!decision.allowed) expect(decision.dimension).toBe("ip_concurrent_sessions");
  });

  it("denies the IP on the daily boundary", () => {
    const decision = assessSessionStart({ ...withinAll, ipToday: RATE_LIMITS.ipDailySessions });
    expect(decision.allowed).toBe(false);
    if (!decision.allowed) expect(decision.dimension).toBe("ip_daily_sessions");
  });

  it("puts the learner's own limit ahead of the shared IP limit", () => {
    const decision = assessSessionStart({
      learnerActive: 1,
      learnerToday: 0,
      ipActive: RATE_LIMITS.ipConcurrentSessions,
      ipToday: RATE_LIMITS.ipDailySessions,
    });
    expect(decision.allowed).toBe(false);
    if (!decision.allowed) expect(decision.dimension).toBe("learner_concurrent_sessions");
  });

  it("always returns a spoken sentence, never a bare code", () => {
    for (const message of Object.values(RATE_LIMIT_MESSAGES)) {
      expect(message.length).toBeGreaterThan(0);
      expect(message).not.toMatch(/^[A-Z_]+$/);
    }
  });
});

describe("rate limits — pre-session scene intent per IP (AC-28)", () => {
  it("allows every attempt up to the daily IP allowance", () => {
    expect(assessSceneIntentAttempt(RATE_LIMITS.ipSceneIntentPerDay).allowed).toBe(true);
  });

  it("refuses the attempt past the allowance with a spoken sentence", () => {
    const decision = assessSceneIntentAttempt(RATE_LIMITS.ipSceneIntentPerDay + 1);
    expect(decision).toEqual({
      allowed: false,
      dimension: "ip_scene_intent",
      message: RATE_LIMIT_MESSAGES.ip_scene_intent,
    });
    expect(decision.allowed ? "" : decision.message).toMatch(/[一-鿿]/);
  });
});

describe("rate limits — per-session duration and turns (AC-28)", () => {
  it("allows just under twenty minutes and denies at the boundary", () => {
    expect(assessSessionDuration(RATE_LIMITS.sessionDurationMs - 1).allowed).toBe(true);
    const decision = assessSessionDuration(RATE_LIMITS.sessionDurationMs);
    expect(decision.allowed).toBe(false);
    if (!decision.allowed) expect(decision.dimension).toBe("session_duration");
  });

  it("allows the hundredth turn and denies the hundred-and-first", () => {
    expect(assessSessionTurns(RATE_LIMITS.sessionTurns - 1).allowed).toBe(true);
    const decision = assessSessionTurns(RATE_LIMITS.sessionTurns);
    expect(decision.allowed).toBe(false);
    if (!decision.allowed) expect(decision.dimension).toBe("session_turns");
  });
});
