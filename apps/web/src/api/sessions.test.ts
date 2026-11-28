import { describe, expect, it } from "vitest";
import { sessionKeys } from "./sessions.ts";

describe("session cache keys", () => {
  it("scopes every key by learner and session", () => {
    const key = sessionKeys.events("learner-1", "session-1");
    expect(key).toContain("learner-1");
    expect(key).toContain("session-1");

    const voice = sessionKeys.voiceTurn("learner-1", "session-1");
    expect(voice).toContain("learner-1");
    expect(voice).toContain("session-1");
  });

  it("keeps two learners' sessions distinct even with the same session id", () => {
    expect(sessionKeys.detail("learner-a", "session-1")).not.toEqual(
      sessionKeys.detail("learner-b", "session-1"),
    );
  });

  it("keeps two sessions of one learner distinct", () => {
    expect(sessionKeys.detail("learner-1", "session-a")).not.toEqual(
      sessionKeys.detail("learner-1", "session-b"),
    );
  });
});
