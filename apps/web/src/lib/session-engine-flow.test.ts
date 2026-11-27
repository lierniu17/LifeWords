import { PHONE_CALL_SCENE_ID } from "@app/shared";
import { describe, expect, it } from "vitest";
import type { KeyValueStorage } from "./learner-id.ts";
import { sessionReducer } from "./session-engine.ts";
import {
  answerCorrect,
  finishWord,
  select,
  startTeaching,
  T0,
  tick,
  toTextPriority,
  wordOf,
} from "./session-engine-test-helpers.ts";
import { initialState, type SessionEngineState } from "./session-engine-types.ts";
import { hydrateState, sessionLimitReached, toStoredProgress } from "./session-persistence.ts";
import { type StoredProgress, saveProgress } from "./session-progress.ts";
import { displayPromptText, groupProgress, spokenPromptText } from "./session-selectors.ts";

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

describe("SSE completion and resume", () => {
  it("a done event moves the session to the summary and unions lit words", () => {
    let state = toTextPriority(startTeaching());
    const word = wordOf(state);
    state = select(state, word);

    const at = tick();
    state = sessionReducer(state, {
      type: "event",
      event: { id: "9", type: "done", at, lit_words: ["接"] },
      now: at,
    });

    expect(state.phase).toBe("summary");
    expect(state.litWords).toContain(word);
    expect(state.litWords).toContain("接");
  });

  it("AC-24: hydrate resumes at the start of the stored group, never mid-word", () => {
    const storage = memoryStorage();
    const stored: StoredProgress = {
      learnerId: "learner-1",
      sessionId: "session-1",
      sceneId: PHONE_CALL_SCENE_ID,
      groupIndex: 2,
      wordIndex: 3,
      stage: "real_interface",
      phase: "teaching",
      litWords: ["谁", "妈"],
      strugglingWords: [],
      endReason: null,
      startedAt: T0,
      updatedAt: T0 + 5000,
    };
    saveProgress(storage, stored);

    const hydrated = hydrateState(storage, "learner-1", T0 + 6000);
    expect(hydrated.phase).toBe("resume");
    expect(hydrated.groupIndex).toBe(2);
    expect(hydrated.wordIndex).toBe(0);
    expect(hydrated.stage).toBe("icon_guided");

    const resumed = sessionReducer(hydrated, {
      type: "resume",
      groupIndex: hydrated.groupIndex,
      now: tick(),
    });
    expect(resumed.phase).toBe("group_intro");
    expect(resumed.groupIndex).toBe(2);
  });

  it("AC-24: the create response's stored group starts the session on the resume card", () => {
    let state = initialState(T0);
    state = sessionReducer(state, {
      type: "startSession",
      sessionId: "session-2",
      sceneId: PHONE_CALL_SCENE_ID,
      now: T0,
      resumeGroup: 2,
    });
    expect(state.phase).toBe("resume");
    expect(state.groupIndex).toBe(2);
    expect(state.wordIndex).toBe(0);
    expect(state.stage).toBe("icon_guided");
  });

  it("reconciles the server's group/lit words while on the resume card only", () => {
    let state = initialState(T0);
    state = sessionReducer(state, {
      type: "startSession",
      sessionId: "session-2",
      sceneId: PHONE_CALL_SCENE_ID,
      now: T0,
      resumeGroup: 2,
    });
    state = sessionReducer(state, {
      type: "reconcileProgress",
      groupIndex: 3,
      litWords: ["谁", "妈"],
      strugglingWords: ["家"],
    });
    expect(state.groupIndex).toBe(3);
    expect(state.litWords).toEqual(["谁", "妈"]);
    expect(state.strugglingWords).toEqual(["家"]);

    // Once teaching has started, a late query must not move the learner.
    state = sessionReducer(state, { type: "resume", groupIndex: 3, now: tick() });
    state = sessionReducer(state, {
      type: "reconcileProgress",
      groupIndex: 4,
      litWords: ["接"],
    });
    expect(state.groupIndex).toBe(3);
    expect(state.litWords).not.toContain("接");
  });

  it("hydrate restores a summary after a refresh instead of restarting teaching", () => {
    const storage = memoryStorage();
    saveProgress(storage, {
      ...toStoredProgress(makeSummaryState(), "learner-1", T0 + 1000),
      phase: "summary",
    });

    const hydrated = hydrateState(storage, "learner-1", T0 + 2000);
    expect(hydrated.phase).toBe("summary");
    expect(hydrated.summaryStep).toBe("grid");
  });

  it("AC-22: the 20-minute cap is decided by the shared rate-limit table", () => {
    expect(sessionLimitReached(T0, T0 + 20 * 60_000 - 1)).toBe(false);
    expect(sessionLimitReached(T0, T0 + 20 * 60_000)).toBe(true);
    expect(sessionLimitReached(null, T0)).toBe(false);
  });
});

describe("progress and prompts", () => {
  it("moves the progress bar within a group without ever leaving 0..1", () => {
    const state = startTeaching();
    expect(groupProgress(state)).toBeGreaterThanOrEqual(0);
    expect(groupProgress(state)).toBeLessThan(1);
    expect(groupProgress(finishWord(state))).toBeLessThan(1);
  });

  it("AC-10: the visible verification prompt never writes the target glyph", () => {
    let state = toTextPriority(startTeaching());
    const target = wordOf(state);
    expect(displayPromptText(state)).toBe("听一听，是哪一个。");
    expect(displayPromptText(state)).not.toContain(target);
    // The only channel that carries the target is the spoken line.
    expect(spokenPromptText(state)).toContain(target);

    state = select(state, "错");
    expect(displayPromptText(state)).toContain("再念一遍");
    expect(displayPromptText(state)).not.toContain(target);
  });

  it("AC-10: the real-interface prompt does not spell the target either", () => {
    let state = toTextPriority(startTeaching());
    const target = wordOf(state);
    state = answerCorrect(state);
    state = answerCorrect(state);
    expect(state.stage).toBe("real_interface");

    expect(displayPromptText(state)).toBe("在真的手机界面上，找一找它。");
    expect(displayPromptText(state)).not.toContain(target);
    expect(spokenPromptText(state)).toContain(target);
  });
});

function makeSummaryState(): SessionEngineState {
  let state = startTeaching();
  state = sessionReducer(state, { type: "fatigue", now: tick() });
  return state;
}
