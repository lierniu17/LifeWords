import { PHONE_CALL_SCENE_ID } from "@app/shared";
import { describe, expect, it } from "vitest";
import { sessionReducer } from "./session-engine.ts";
import {
  answerCorrect,
  finishGroup,
  finishWord,
  select,
  startTeaching,
  T0,
  tick,
  toTextPriority,
  wordOf,
} from "./session-engine-test-helpers.ts";
import type { SessionEngineState } from "./session-engine-types.ts";
import { initialState } from "./session-engine-types.ts";
import { candidateViews, currentGroup, currentWord, litWordsInGroup } from "./session-selectors.ts";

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

  const say = (state: SessionEngineState, transcript: string, confidence = 0.95) =>
    sessionReducer(state, { type: "voiceAnswer", transcript, confidence, now: tick() });
  const answer = (state: SessionEngineState, accepted: boolean) =>
    sessionReducer(state, { type: "confirmAnswer", accepted, now: tick() });

  it.each([0.95, 0.1])("AC-17: a match is recorded whatever the confidence (%s)", (c) => {
    const state = say(toTextPriority(startTeaching()), "谁", c);
    expect(state.view).toBe("feedback");
    expect(state.attempts).toHaveLength(1);
  });

  it("AC-17: silence drops to rung 2 and never climbs back from rung 3", () => {
    const start = toTextPriority(startTeaching());
    const state = say(start, "");
    expect(state.fallbackLevel).toBe(2);
    expect(state.attempts).toEqual([]);
    expect(say({ ...start, fallbackLevel: 3 }, "").fallbackLevel).toBe(3);
  });

  it("AC-17: a miss asks first; accepting a misheard phrase cannot light the word", () => {
    let state = say(toTextPriority(startTeaching()), "小殿下", 0.99);
    expect(state.view).toBe("confirm");
    expect(state.attempts).toEqual([]);

    state = answer(state, true);
    expect(state.attempts).toMatchObject([{ correct: false }]);
    expect(state.litWords).toEqual([]);
    expect(state.fallbackLevel).toBe(1);
  });

  it("AC-17: rejecting the transcript records nothing; a second miss drops to rung 2", () => {
    let state = answer(say(toTextPriority(startTeaching()), "小殿下"), false);
    expect(state).toMatchObject({ view: "main", attempts: [], fallbackLevel: 0 });

    state = say(state, "小殿下");
    expect(state).toMatchObject({ view: "main", attempts: [], fallbackLevel: 2 });
    expect(state.consecutiveMisses).toBe(0);
  });

  it("AC-17: a longer phrase containing the target is not a match", () => {
    expect(say(toTextPriority(startTeaching()), "谁打电话").view).toBe("confirm");
  });

  it("AC-17: a tap clears earlier misses", () => {
    let state = answer(say(toTextPriority(startTeaching()), "小殿下"), false);
    expect(state.consecutiveMisses).toBe(1);
    state = sessionReducer(state, { type: "select", word: "谁", now: tick() });
    expect(state.consecutiveMisses).toBe(0);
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
