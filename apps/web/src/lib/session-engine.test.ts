import { PHONE_CALL_SCENE_ID } from "@app/shared";
import { describe, expect, it } from "vitest";
import type { KeyValueStorage } from "./learner-id.ts";
import { sessionReducer } from "./session-engine.ts";
import { initialState, type SessionEngineState } from "./session-engine-types.ts";
import { hydrateState, sessionLimitReached, toStoredProgress } from "./session-persistence.ts";
import { type StoredProgress, saveProgress } from "./session-progress.ts";
import {
  candidateViews,
  currentGroup,
  currentWord,
  groupProgress,
  litWordsInGroup,
  promptText,
} from "./session-selectors.ts";

const T0 = 1_000_000;
let clock = T0;

function tick(ms = 100): number {
  clock += ms;
  return clock;
}

function wordOf(state: SessionEngineState): string {
  const word = currentWord(state);
  if (!word) throw new Error("no current word");
  return word;
}

function startTeaching(): SessionEngineState {
  clock = T0;
  let state = initialState(clock);
  state = sessionReducer(state, {
    type: "startSession",
    sessionId: "session-1",
    sceneId: PHONE_CALL_SCENE_ID,
    now: clock,
  });
  state = sessionReducer(state, { type: "primingDone", now: tick() });
  state = sessionReducer(state, { type: "startGroup", now: tick() });
  return state;
}

function select(state: SessionEngineState, word: string, ms = 100): SessionEngineState {
  return sessionReducer(state, { type: "select", word, now: tick(ms) });
}

function answerCorrect(state: SessionEngineState): SessionEngineState {
  const answered = select(state, wordOf(state));
  return sessionReducer(answered, { type: "feedbackDone", now: tick() });
}

function toTextPriority(state: SessionEngineState): SessionEngineState {
  return sessionReducer(state, { type: "repeatDone", now: tick() });
}

function finishWord(state: SessionEngineState): SessionEngineState {
  let next = state;
  if (next.stage === "icon_guided") next = toTextPriority(next);
  next = answerCorrect(next);
  next = answerCorrect(next);
  next = answerCorrect(next);
  next = answerCorrect(next);
  return next;
}

const GROUP_COUNTS: Record<number, number> = { 1: 3, 2: 4, 3: 4, 4: 4 };

function finishGroup(state: SessionEngineState): SessionEngineState {
  let next = state;
  const count = GROUP_COUNTS[next.groupIndex] ?? 0;
  for (let index = 0; index < count; index++) {
    next = finishWord(next);
    next = sessionReducer(next, { type: "continueAfterWord", now: tick() });
  }
  return next;
}

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

describe("session entry", () => {
  it("starts at the scene picker and moves priming -> group intro -> teaching", () => {
    let state = initialState(T0);
    expect(state.phase).toBe("scene_select");

    state = sessionReducer(state, {
      type: "startSession",
      sessionId: "s1",
      sceneId: PHONE_CALL_SCENE_ID,
      now: T0,
    });
    expect(state.phase).toBe("priming");
    expect(state.litWords).toEqual([]);

    state = sessionReducer(state, { type: "primingDone", now: T0 + 1 });
    expect(state.phase).toBe("group_intro");
    expect(state.groupIndex).toBe(1);

    state = sessionReducer(state, { type: "startGroup", now: T0 + 2 });
    expect(state.phase).toBe("teaching");
    expect(state.stage).toBe("icon_guided");
    expect(currentWord(state)).toBe("谁");
    expect(currentGroup(state)?.words).toHaveLength(3);
  });

  it("AC-4: priming produces no attempts and lights nothing", () => {
    let state = initialState(T0);
    state = sessionReducer(state, {
      type: "startSession",
      sessionId: "s1",
      sceneId: PHONE_CALL_SCENE_ID,
      now: T0,
    });
    state = sessionReducer(state, {
      type: "event",
      event: { id: "2", type: "content", at: T0, text: "听，电话响了。" },
      now: T0,
    });

    expect(state.phase).toBe("priming");
    expect(state.primingText).toBe("听，电话响了。");
    expect(state.attempts).toEqual([]);
    expect(state.litWords).toEqual([]);
  });
});

describe("three-stage progression (AC-5, AC-11, AC-12)", () => {
  it("does not advance after one correct selection", () => {
    let state = toTextPriority(startTeaching());
    const word = wordOf(state);
    state = select(state, word);

    expect(state.stage).toBe("text_priority");
    expect(state.view).toBe("feedback");
    expect(state.litWords).toContain(word);
  });

  it("advances text_priority -> real_interface after two consecutive correct", () => {
    let state = toTextPriority(startTeaching());
    state = answerCorrect(state);
    state = answerCorrect(state);

    expect(state.stage).toBe("real_interface");
    expect(state.view).toBe("main");
  });

  it("completes a word only after real_interface verifies, then moves to the next word", () => {
    let state = toTextPriority(startTeaching());
    const firstWord = wordOf(state);
    state = answerCorrect(state);
    state = answerCorrect(state);
    state = answerCorrect(state);
    state = answerCorrect(state);

    expect(state.view).toBe("word_complete");
    expect(state.litWords).toContain(firstWord);

    state = sessionReducer(state, { type: "continueAfterWord", now: tick() });
    expect(currentWord(state)).toBe("妈");
    expect(state.stage).toBe("icon_guided");
  });

  it("does not light a word when the response takes exactly 5000 ms", () => {
    let state = toTextPriority(startTeaching());
    state = select(state, wordOf(state), 5000);

    expect(state.litWords).toEqual([]);
    expect(state.view).toBe("feedback");
  });

  it("AC-9: a repeat turn never judges; any voice answer leaves icon_guided with no evidence", () => {
    let state = startTeaching();
    state = sessionReducer(state, {
      type: "voiceAnswer",
      transcript: "随便说点什么",
      confidence: 0.99,
      now: tick(),
    });

    expect(state.stage).toBe("text_priority");
    expect(state.litWords).toEqual([]);
    expect(state.attempts).toEqual([]);
  });
});

describe("fallback ladder (AC-15, AC-16, AC-17)", () => {
  it("walks 4 -> 2 candidates as the rungs descend", () => {
    let state = toTextPriority(startTeaching());
    expect(candidateViews(state)).toHaveLength(4);

    state = select(state, "不是这个字");
    expect(state.fallbackLevel).toBe(1);
    expect(candidateViews(state)).toHaveLength(4);

    state = select(state, "不是这个字");
    expect(state.fallbackLevel).toBe(2);
    expect(candidateViews(state)).toHaveLength(2);

    state = select(state, "不是这个字");
    expect(state.fallbackLevel).toBe(3);
    expect(candidateViews(state)).toHaveLength(2);
  });

  it("marks a struggling word after rung 3 fails and continues the group", () => {
    let state = toTextPriority(startTeaching());
    const word = wordOf(state);
    state = select(state, "错");
    state = select(state, "错");
    state = select(state, "错");
    state = select(state, "错");

    expect(state.view).toBe("struggling");
    expect(state.strugglingWords).toContain(word);

    state = sessionReducer(state, { type: "continueAfterStruggling", now: tick() });
    expect(currentWord(state)).toBe("妈");
    expect(state.phase).toBe("teaching");
  });

  it("does not light a correct answer that still used a fallback", () => {
    let state = toTextPriority(startTeaching());
    const word = wordOf(state);
    state = select(state, "错");
    state = answerCorrect(state);
    expect(state.litWords).not.toContain(word);

    state = answerCorrect(state);
    expect(state.litWords).toContain(word);
  });

  it("AC-17: low confidence drops straight to rung 2 without recording evidence", () => {
    let state = toTextPriority(startTeaching());
    state = sessionReducer(state, {
      type: "voiceAnswer",
      transcript: "接",
      confidence: 0.2,
      now: tick(),
    });

    expect(state.fallbackLevel).toBe(2);
    expect(state.attempts).toEqual([]);
    expect(state.litWords).toEqual([]);
  });

  it("AC-17: medium confidence asks for confirmation before recording", () => {
    let state = toTextPriority(startTeaching());
    state = sessionReducer(state, {
      type: "voiceAnswer",
      transcript: "谁",
      confidence: 0.7,
      now: tick(),
    });
    expect(state.view).toBe("confirm");
    expect(state.attempts).toEqual([]);

    state = sessionReducer(state, { type: "confirmAnswer", accepted: true, now: tick() });
    expect(state.view).toBe("feedback");
    expect(state.attempts).toHaveLength(1);
  });
});

describe("group and session completion", () => {
  it("shows the lightweight group end and continues to the next group intro", () => {
    let state = finishGroup(startTeaching());
    expect(state.phase).toBe("group_complete");
    expect(litWordsInGroup(state)).toEqual(["谁", "妈", "家"]);

    state = sessionReducer(state, { type: "continueAfterGroup", now: tick() });
    expect(state.phase).toBe("group_intro");
    expect(state.groupIndex).toBe(2);
  });

  it("finishes all four groups and enters the summary with every lit word", () => {
    let state = startTeaching();
    for (let group = 1; group <= 4; group++) {
      state = finishGroup(state);
      state = sessionReducer(state, { type: "continueAfterGroup", now: tick() });
      if (group < 4) {
        state = sessionReducer(state, { type: "startGroup", now: tick() });
      }
    }

    expect(state.phase).toBe("summary");
    expect(state.endReason).toBe("completed");
    expect(state.litWords).toHaveLength(15);
  });

  it("AC-22: wrap-up mid-unit finishes the current word, then goes to the summary", () => {
    let state = startTeaching();
    state = sessionReducer(state, { type: "wrapUp", now: tick() });
    expect(state.wrapUpRequested).toBe(true);
    expect(state.phase).toBe("teaching");

    state = finishWord(state);
    expect(state.view).toBe("word_complete");

    state = sessionReducer(state, { type: "continueAfterWord", now: tick() });
    expect(state.phase).toBe("summary");
    expect(state.endReason).toBe("time_limit");
  });

  it("AC-22: wrap-up at a word boundary enters the summary immediately", () => {
    let state = finishWord(startTeaching());
    state = sessionReducer(state, { type: "wrapUp", now: tick() });

    expect(state.phase).toBe("summary");
    expect(state.endReason).toBe("time_limit");
  });

  it("AC-22: fatigue enters the summary immediately, without a follow-up", () => {
    let state = startTeaching();
    state = sessionReducer(state, { type: "fatigue", now: tick() });

    expect(state.phase).toBe("summary");
    expect(state.endReason).toBe("ended_early");
    expect(state.view).toBe("main");
  });

  it("AC-22: a spoken stop phrase ends the session", () => {
    let state = toTextPriority(startTeaching());
    state = sessionReducer(state, {
      type: "voiceAnswer",
      transcript: "我累了",
      confidence: 0.99,
      now: tick(),
    });

    expect(state.phase).toBe("summary");
    expect(state.endReason).toBe("ended_early");
  });

  it("walks summary -> grid -> recap -> done without promising a next session", () => {
    let state = initialState(T0);
    state = sessionReducer(state, {
      type: "startSession",
      sessionId: "s1",
      sceneId: PHONE_CALL_SCENE_ID,
      now: T0,
    });
    state = sessionReducer(state, { type: "fatigue", now: tick() });
    state = sessionReducer(state, { type: "showGrid" });
    expect(state.phase).toBe("summary");
    expect(state.summaryStep).toBe("grid");

    state = sessionReducer(state, { type: "showRecap" });
    expect(state.phase).toBe("recap");

    state = sessionReducer(state, { type: "recapDone" });
    expect(state.phase).toBe("done");
  });
});

describe("SSE completion and resume", () => {
  it("a done event moves the session to the summary and unions lit words", () => {
    let state = toTextPriority(startTeaching());
    const word = wordOf(state);
    state = select(state, word);

    state = sessionReducer(state, {
      type: "event",
      event: { id: "9", type: "done", at: tick(), lit_words: ["接"] },
      now: clock,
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

  it("uses the stage prompt from the shared teaching unit", () => {
    let state = toTextPriority(startTeaching());
    expect(promptText(state)).toContain("选出来");

    state = select(state, "错");
    expect(promptText(state)).toContain("再念一遍");
  });
});

function makeSummaryState(): SessionEngineState {
  let state = startTeaching();
  state = sessionReducer(state, { type: "fatigue", now: tick() });
  return state;
}
