// Session-stage module — effects and voice wiring for the teaching card.
//
// The reducer is pure; this file is where the impure parts live: the microphone,
// scripted playback, the feedback dwell timer and the 20-minute clock. It renders
// exactly one presentational component.

import type { Dispatch } from "react";
import { useEffect, useRef, useState } from "react";
import type { SessionAction, SessionEngineState } from "../../../lib/session-engine-types.ts";
import { sessionLimitReached } from "../../../lib/session-persistence.ts";
import { currentWord, promptText } from "../../../lib/session-selectors.ts";
import { useScriptedSpeech } from "../../../lib/use-scripted-speech.ts";
import { useVoiceInput } from "../voice-input/index.ts";
import { SessionStage } from "./SessionStage.tsx";

export interface SessionStageModuleProps {
  learnerId: string;
  state: SessionEngineState;
  dispatch: Dispatch<SessionAction>;
}

const FEEDBACK_DWELL_MS = 900;

export function SessionStageModule({ learnerId, state, dispatch }: SessionStageModuleProps) {
  // Priming readiness is scoped to the session id, so a new session must wait
  // for its own line even if the previous one had finished.
  const [primingDoneFor, setPrimingDoneFor] = useState<string | null>(null);
  const primingReady = state.sessionId !== null && primingDoneFor === state.sessionId;
  const stateRef = useRef(state);
  stateRef.current = state;

  // AC-UI-7: every state change that matters gets a spoken equivalent, not just
  // a colour. The same scripted-speech path is used for prompts, feedback, the
  // lit confirmation and the group-end sentence.
  const audioText = (() => {
    // Wait for the SSE `content` event before speaking: playing a guessed line
    // first would let "准备好了" unlock before the real priming line finished
    // (AC-3). The button stays disabled while this is empty.
    if (state.phase === "priming") return state.primingText ?? "";
    if (state.phase === "group_intro") {
      return `第 ${state.groupIndex} 组，${state.groupIndex === 1 ? "三个" : "四个"}字。`;
    }
    if (state.phase === "group_complete") {
      return `第 ${state.groupIndex} 组学完了，马上继续。`;
    }
    if (state.phase !== "teaching") return "";

    const word = currentWord(state) ?? "";
    if (state.view === "feedback") {
      return state.litWords.includes(word) ? `对了，这是${word}。已点亮。` : `对了，这是${word}。`;
    }
    if (state.view === "word_complete") return `${word}，学完了。`;
    if (state.view === "struggling") return "这个字不好认，我们过几天再回来看看它。";
    if (state.view === "confirm") return `我听到的是${state.lastTranscript ?? ""}，对吗？`;
    return promptText(state);
  })();

  const speech = useScriptedSpeech(audioText, {
    onDone: () => {
      if (stateRef.current.phase === "priming") setPrimingDoneFor(stateRef.current.sessionId);
    },
  });

  // Correct-answer feedback is a short, self-dismissing confirmation; wrong
  // answers stay on the fallback screen until the learner acts.
  useEffect(() => {
    if (state.view !== "feedback") return;
    const timer = setTimeout(() => {
      dispatch({ type: "feedbackDone", now: Date.now() });
    }, FEEDBACK_DWELL_MS);
    return () => clearTimeout(timer);
  }, [dispatch, state.view]);

  // AC-22: at 20 minutes, ask the reducer to wrap up. The reducer decides
  // whether the current unit still has to finish.
  useEffect(() => {
    const timer = setInterval(() => {
      const current = stateRef.current;
      if (current.phase !== "teaching" && current.phase !== "group_intro") return;
      if (current.wrapUpRequested) return;
      if (!sessionLimitReached(current.startedAt, Date.now())) return;
      dispatch({ type: "wrapUp", now: Date.now() });
    }, 1000);
    return () => clearInterval(timer);
  }, [dispatch]);

  const voice = useVoiceInput({
    learnerId,
    sessionId: state.sessionId,
    context: state.stage === "icon_guided" ? "repeat" : "verify",
    fallbackTranscript: currentWord(state) ?? "",
    onResult: (result) => {
      dispatch({
        type: "voiceAnswer",
        transcript: result.transcript,
        confidence: result.confidence,
        now: Date.now(),
      });
    },
  });

  return (
    <SessionStage
      state={state}
      primingReady={primingReady}
      listening={voice.listening}
      voiceError={voice.error}
      audioPlaying={speech.playing && (state.phase === "priming" || state.phase === "teaching")}
      onStartPriming={() => dispatch({ type: "primingDone", now: Date.now() })}
      onStartGroup={() => dispatch({ type: "startGroup", now: Date.now() })}
      onRepeatToggle={voice.toggle}
      onRepeatConfirmed={() => dispatch({ type: "repeatDone", now: Date.now() })}
      onSelect={(word) => dispatch({ type: "select", word, now: Date.now() })}
      onVoiceConfirm={(accepted) => dispatch({ type: "confirmAnswer", accepted, now: Date.now() })}
      onContinueAfterWord={() => dispatch({ type: "continueAfterWord", now: Date.now() })}
      onContinueAfterStruggling={() =>
        dispatch({ type: "continueAfterStruggling", now: Date.now() })
      }
      onContinueAfterGroup={() => dispatch({ type: "continueAfterGroup", now: Date.now() })}
      onResume={() => dispatch({ type: "resume", groupIndex: state.groupIndex, now: Date.now() })}
      onFatigue={() => dispatch({ type: "fatigue", now: Date.now() })}
    />
  );
}
