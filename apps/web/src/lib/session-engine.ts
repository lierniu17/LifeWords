// The session orchestrator — a pure reducer over the cross-tier contracts.
//
// Why this exists in the browser: @app/shared already holds every teaching
// judgement (stage transitions, verification, lit, fallback, utterance match, time
// limit). The browser runs the same functions the Bridge persists from, which is
// exactly why ADR 0002 put them in the shared package. This module only
// orchestrates them into the seven wireframe scenes; it never re-implements a
// judgement.
//
// Persistence note: batch 2 exposes session creation, the SSE stream and session
// end, but no spoken-turn endpoint, so this reducer also *is* the UI's source of
// truth for the current teaching position. `litWords` is therefore accumulated
// here; the server's `done.lit_words` stays empty until evidence writes are
// wired. Resume still honours the group-boundary rule (AC-24) via the local
// mirror in session-progress.ts.

import {
  bandFromUtterance,
  fallbackLevelForBand,
  type GroupIndex,
  isExactSpokenAnswer,
  isUnitVerified,
  isWordLit,
  resolveFallback,
  transitionStage,
} from "@app/shared";
import {
  type EngineAttempt,
  initialState,
  type SessionAction,
  type SessionEndReason,
  type SessionEngineState,
} from "./session-engine-types.ts";
import { currentGroup, currentWord } from "./session-selectors.ts";
import { detectStopIntent } from "./stop-intent.ts";

function nextGroupIndex(current: GroupIndex): GroupIndex | null {
  if (current === 1) return 2;
  if (current === 2) return 3;
  if (current === 3) return 4;
  return null;
}

function addUnique(words: string[], word: string): string[] {
  return words.includes(word) ? words : [...words, word];
}

function wordCount(state: SessionEngineState): number {
  return currentGroup(state)?.words.length ?? 0;
}

function moveToSummary(state: SessionEngineState, reason: Exclude<SessionEndReason, null>) {
  return {
    ...state,
    phase: "summary" as const,
    endReason: reason,
    summaryStep: "intro" as const,
    view: "main" as const,
    pendingStage: null,
    pendingTranscript: null,
  };
}

function moveToNextWord(state: SessionEngineState, now: number): SessionEngineState {
  if (state.wrapUpRequested) return moveToSummary(state, "time_limit");
  if (state.wordIndex + 1 < wordCount(state)) {
    return {
      ...state,
      wordIndex: state.wordIndex + 1,
      stage: "icon_guided",
      attempts: [],
      fallbackLevel: 0,
      view: "main",
      pendingStage: null,
      pendingTranscript: null,
      promptAt: now,
    };
  }
  return {
    ...state,
    phase: "group_complete",
    view: "main",
    pendingStage: null,
    pendingTranscript: null,
  };
}

function applyCorrectAttempt(
  state: SessionEngineState,
  attempt: EngineAttempt,
): SessionEngineState {
  const target = currentWord(state);
  if (!target) return state;

  const attempts = [...state.attempts, attempt];
  const lit = isWordLit({
    stage: state.stage,
    correct: attempt.correct,
    had_fallback: attempt.had_fallback,
    response_latency_ms: attempt.response_latency_ms,
  });
  const litWords = lit ? addUnique(state.litWords, target) : state.litWords;

  if (isUnitVerified(attempts)) {
    if (state.stage === "text_priority") {
      const transition = transitionStage("text_priority", "real_interface");
      if (transition.ok) {
        return {
          ...state,
          attempts,
          litWords,
          view: "feedback",
          pendingStage: "real_interface",
          fallbackLevel: 0,
        };
      }
    }
    if (state.stage === "real_interface") {
      return {
        ...state,
        attempts,
        litWords,
        view: "word_complete",
        pendingStage: null,
        fallbackLevel: 0,
      };
    }
  }

  return {
    ...state,
    attempts,
    litWords,
    view: "feedback",
    pendingStage: null,
    // A correct attempt ends the fallback: the next attempt is unprompted, which
    // is what the "last attempt without fallback" rule is measuring.
    fallbackLevel: 0,
  };
}

function applyWrongAttempt(
  state: SessionEngineState,
  attempt: EngineAttempt,
  now: number,
): SessionEngineState {
  const target = currentWord(state);
  if (!target) return state;

  // Wrong attempts must be recorded too: `isUnitVerified` looks at the last two
  // attempts, and dropping a wrong one would let correct-wrong-correct read as
  // two consecutive correct.
  const attempts = [...state.attempts, attempt];
  const resolved = resolveFallback(state.fallbackLevel);
  if (resolved.action === "prompt") {
    return {
      ...state,
      attempts,
      fallbackLevel: resolved.level,
      view: "main",
      pendingStage: null,
      pendingTranscript: null,
      promptAt: now,
    };
  }

  return {
    ...state,
    attempts,
    strugglingWords: addUnique(state.strugglingWords, target),
    view: "struggling",
    fallbackLevel: 0,
    pendingStage: null,
    pendingTranscript: null,
    promptAt: now,
  };
}

function recordSelection(state: SessionEngineState, word: string, now: number): SessionEngineState {
  const target = currentWord(state);
  if (!target) return state;
  if (state.phase !== "teaching" || state.view !== "main") return state;
  if (state.stage === "icon_guided") return state;

  const attempt: EngineAttempt = {
    correct: word === target,
    had_fallback: state.fallbackLevel > 0,
    response_latency_ms: Math.max(0, now - state.promptAt),
  };

  const answered = { ...state, consecutiveMisses: 0 };
  return attempt.correct
    ? applyCorrectAttempt(answered, attempt)
    : applyWrongAttempt(answered, attempt, now);
}

export function sessionReducer(
  state: SessionEngineState,
  action: SessionAction,
): SessionEngineState {
  switch (action.type) {
    case "startSession": {
      const started: SessionEngineState = {
        ...initialState(action.now),
        sceneId: action.sceneId,
        sessionId: action.sessionId,
        startedAt: action.now,
      };
      // AC-24: a learner with a stored group boundary skips the priming sheet
      // and lands on the resume card at that group's start.
      if (action.resumeGroup) {
        return {
          ...started,
          phase: "resume",
          groupIndex: action.resumeGroup,
          wordIndex: 0,
          stage: "icon_guided",
        };
      }
      return { ...started, phase: "priming" };
    }

    case "reconcileProgress": {
      if (state.phase !== "resume") return state;
      const litWords = action.litWords
        ? [...state.litWords, ...action.litWords.filter((word) => !state.litWords.includes(word))]
        : state.litWords;
      const strugglingWords = action.strugglingWords
        ? [
            ...state.strugglingWords,
            ...action.strugglingWords.filter((word) => !state.strugglingWords.includes(word)),
          ]
        : state.strugglingWords;
      return {
        ...state,
        phase: "resume",
        groupIndex: action.groupIndex,
        wordIndex: 0,
        stage: "icon_guided",
        litWords,
        strugglingWords,
      };
    }

    case "primingDone":
      if (state.phase !== "priming") return state;
      if (state.wrapUpRequested) return moveToSummary(state, "time_limit");
      return { ...state, phase: "group_intro", groupIndex: 1, wordIndex: 0, promptAt: action.now };

    case "startGroup":
      if (state.phase !== "group_intro") return state;
      if (state.wrapUpRequested) return moveToSummary(state, "time_limit");
      return {
        ...state,
        phase: "teaching",
        stage: "icon_guided",
        wordIndex: 0,
        attempts: [],
        fallbackLevel: 0,
        view: "main",
        pendingStage: null,
        pendingTranscript: null,
        promptAt: action.now,
      };

    case "repeatDone": {
      if (state.phase !== "teaching" || state.stage !== "icon_guided") return state;
      const transition = transitionStage("icon_guided", "text_priority");
      if (!transition.ok) return state;
      return {
        ...state,
        stage: "text_priority",
        attempts: [],
        fallbackLevel: 0,
        consecutiveMisses: 0,
        view: "main",
        pendingStage: null,
        pendingTranscript: null,
        promptAt: action.now,
      };
    }

    case "select":
      return recordSelection(state, action.word, action.now);

    case "voiceAnswer": {
      if (state.phase !== "teaching") return state;
      if (detectStopIntent(action.transcript)) return moveToSummary(state, "ended_early");

      // During icon_guided the repeat is never judged (AC-9): whatever was heard
      // only ends the repeat turn.
      if (state.stage === "icon_guided") {
        return sessionReducer(state, { type: "repeatDone", now: action.now });
      }

      const target = currentWord(state);
      if (!target) return state;

      const band = bandFromUtterance({
        transcript: action.transcript,
        expected: [target],
        consecutiveMisses: state.consecutiveMisses,
      });
      if (band === "low") {
        // AC-17: nothing usable was heard, so skip rung 1.
        return {
          ...state,
          fallbackLevel: fallbackLevelForBand(band, state.fallbackLevel),
          consecutiveMisses: 0,
          view: "main",
          pendingTranscript: null,
          lastTranscript: action.transcript,
          promptAt: action.now,
        };
      }

      if (band === "medium") {
        return {
          ...state,
          consecutiveMisses: state.consecutiveMisses + 1,
          view: "confirm",
          pendingTranscript: action.transcript,
          lastTranscript: action.transcript,
        };
      }

      return recordSelection(state, target, action.now);
    }

    case "confirmAnswer": {
      if (state.view !== "confirm") return state;
      const target = currentWord(state);
      if (!target) return state;
      const heard = state.pendingTranscript ?? "";
      const asked = { ...state, view: "main" as const, pendingTranscript: null };
      // "No" means the machine misheard: not an attempt, just ask again.
      if (!action.accepted) return { ...asked, promptAt: action.now };
      // "Yes" confirms WHAT was said. It must not turn a miss into the target.
      return recordSelection(
        asked,
        isExactSpokenAnswer(heard, target) ? target : heard,
        action.now,
      );
    }

    case "feedbackDone": {
      if (state.view !== "feedback") return state;
      if (state.pendingStage) {
        const transition = transitionStage(state.stage, state.pendingStage);
        if (!transition.ok) return { ...state, view: "main", pendingStage: null };
        return {
          ...state,
          stage: state.pendingStage,
          attempts: [],
          fallbackLevel: 0,
          view: "main",
          pendingStage: null,
          promptAt: action.now,
        };
      }
      return { ...state, view: "main", promptAt: action.now };
    }

    case "continueAfterWord":
      if (state.view !== "word_complete") return state;
      return moveToNextWord(state, action.now);

    case "continueAfterStruggling":
      if (state.view !== "struggling") return state;
      return moveToNextWord(state, action.now);

    case "continueAfterGroup": {
      if (state.phase !== "group_complete") return state;
      if (state.wrapUpRequested) return moveToSummary(state, "time_limit");
      const next = nextGroupIndex(state.groupIndex);
      if (!next) return moveToSummary(state, "completed");
      return {
        ...state,
        phase: "group_intro",
        groupIndex: next,
        wordIndex: 0,
        stage: "icon_guided",
        attempts: [],
        fallbackLevel: 0,
        view: "main",
        promptAt: action.now,
      };
    }

    case "wrapUp": {
      if (state.phase === "summary" || state.phase === "recap" || state.phase === "done") {
        return state;
      }
      if (state.phase === "teaching") {
        // "Finish the current unit first" (AC-22): at a word boundary the unit
        // is already over, so the summary can start immediately; mid-unit the
        // flag makes the next word boundary the summary point.
        if (state.view === "word_complete" || state.view === "struggling") {
          return moveToSummary(state, "time_limit");
        }
        return { ...state, wrapUpRequested: true };
      }
      return moveToSummary(state, "time_limit");
    }

    case "fatigue":
      return moveToSummary(state, "ended_early");

    case "showSummary": {
      if (state.phase === "summary" || state.phase === "recap" || state.phase === "done")
        return state;
      const litWords = action.litWords
        ? [...state.litWords, ...action.litWords.filter((word) => !state.litWords.includes(word))]
        : state.litWords;
      return moveToSummary({ ...state, litWords }, state.endReason ?? "completed");
    }

    case "showGrid":
      return { ...state, phase: "summary", summaryStep: "grid" };

    case "showRecap":
      return { ...state, phase: "recap", summaryStep: "recap" };

    case "recapDone":
      return { ...state, phase: "done", summaryStep: "grid" };

    case "resume":
      return {
        ...state,
        phase: "group_intro",
        groupIndex: action.groupIndex,
        wordIndex: 0,
        stage: "icon_guided",
        attempts: [],
        fallbackLevel: 0,
        view: "main",
        promptAt: action.now,
      };

    case "reset":
      return initialState(action.now);

    case "event": {
      const event = action.event;
      if (event.type === "content" && state.phase === "priming") {
        return { ...state, primingText: event.text };
      }
      if (event.type === "done") {
        return sessionReducer(state, {
          type: "showSummary",
          litWords: event.lit_words,
          now: action.now,
        });
      }
      return state;
    }

    default:
      return state;
  }
}

/** The resume card is shown only for a hydrated, interrupted session. */
export function isResumable(state: SessionEngineState): boolean {
  return state.phase === "resume";
}

/** The group whose start the resume card promises (AC-24). */
export function resumeGroup(state: SessionEngineState): GroupIndex {
  return state.groupIndex;
}
