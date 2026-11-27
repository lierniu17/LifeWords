// Shared fixtures for the session-engine tests. Not a test file, so Vitest's
// `src/**/*.test.ts` include ignores it.

import { PHONE_CALL_SCENE_ID } from "@app/shared";
import { sessionReducer } from "./session-engine.ts";
import { initialState, type SessionEngineState } from "./session-engine-types.ts";
import { currentWord } from "./session-selectors.ts";

export const T0 = 1_000_000;
let clock = T0;

export function tick(ms = 100): number {
  clock += ms;
  return clock;
}

export function advanceClock(ms: number): number {
  clock += ms;
  return clock;
}

export function wordOf(state: SessionEngineState): string {
  const word = currentWord(state);
  if (!word) throw new Error("no current word");
  return word;
}

export function startTeaching(): SessionEngineState {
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

export function select(state: SessionEngineState, word: string, ms = 100): SessionEngineState {
  return sessionReducer(state, { type: "select", word, now: tick(ms) });
}

export function answerCorrect(state: SessionEngineState): SessionEngineState {
  const answered = select(state, wordOf(state));
  return sessionReducer(answered, { type: "feedbackDone", now: tick() });
}

export function toTextPriority(state: SessionEngineState): SessionEngineState {
  return sessionReducer(state, { type: "repeatDone", now: tick() });
}

export function finishWord(state: SessionEngineState): SessionEngineState {
  let next = state;
  if (next.stage === "icon_guided") next = toTextPriority(next);
  next = answerCorrect(next);
  next = answerCorrect(next);
  next = answerCorrect(next);
  next = answerCorrect(next);
  return next;
}

const GROUP_COUNTS: Record<number, number> = { 1: 3, 2: 4, 3: 4, 4: 4 };

export function finishGroup(state: SessionEngineState): SessionEngineState {
  let next = state;
  const count = GROUP_COUNTS[next.groupIndex] ?? 0;
  for (let index = 0; index < count; index++) {
    next = finishWord(next);
    next = sessionReducer(next, { type: "continueAfterWord", now: tick() });
  }
  return next;
}
