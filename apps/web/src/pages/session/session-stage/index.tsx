// Session-stage module — effects and voice wiring for the teaching card.
//
// The reducer is pure; this file is where the impure parts live: the microphone,
// scripted playback, the feedback dwell timer and the 20-minute clock. It renders
// exactly one presentational component.

import type { Dispatch } from "react";
import { useEffect, useRef, useState } from "react";
import { type SessionTurnInput, useSubmitTurn } from "../../../api/sessions.ts";
import type { SessionAction, SessionEngineState } from "../../../lib/session-engine-types.ts";
import { sessionLimitReached } from "../../../lib/session-persistence.ts";
import { currentWord, spokenPromptText } from "../../../lib/session-selectors.ts";
import { useBargeIn } from "../../../lib/use-barge-in.ts";
import { usePrimingProbe } from "../../../lib/use-priming-probe.ts";
import { useScriptedSpeech } from "../../../lib/use-scripted-speech.ts";
import { MIC_UNAVAILABLE_MESSAGE } from "../../../voice/mic-permission.ts";
import { useVoiceInput } from "../voice-input/index.ts";
import { SessionStage } from "./SessionStage.tsx";

export interface SessionStageModuleProps {
  learnerId: string;
  state: SessionEngineState;
  dispatch: Dispatch<SessionAction>;
}

const FEEDBACK_DWELL_MS = 900;
const PRIMING_UNFAMILIAR_MESSAGE = "不着急，我们慢慢来";

export function SessionStageModule({ learnerId, state, dispatch }: SessionStageModuleProps) {
  // Priming readiness is scoped to the session id, so a new session must wait
  // for its own line even if the previous one had finished.
  const [primingDoneFor, setPrimingDoneFor] = useState<string | null>(null);
  const primingReady = state.sessionId !== null && primingDoneFor === state.sessionId;
  const [syncError, setSyncError] = useState<string | null>(null);
  // Spoken-turn notices: "hold on" (AC-18) and the cached transition line when
  // live TTS failed (AC-25). They sit in the same banner slot as errors because
  // the learner sees one status strip, not a stack of them.
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const turn = useSubmitTurn(learnerId, state.sessionId);
  const busyRef = useRef(false);

  // The local reducer stays the instant UI; the same turn is persisted first so
  // evidence and scene_progress are never behind what the learner sees. A
  // failed write is recoverable: keep the screen, say so, let them retry.
  const submit = (input: SessionTurnInput, after: () => void): void => {
    if (!stateRef.current.sessionId) {
      after();
      return;
    }
    if (busyRef.current) return;
    busyRef.current = true;
    turn.mutate(input, {
      onSuccess: () => {
        busyRef.current = false;
        setSyncError(null);
        after();
      },
      onError: () => {
        busyRef.current = false;
        setSyncError("进度没记上，稍后再试。");
      },
    });
  };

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
    // The spoken line carries the target word; the visible prompt deliberately
    // does not (AC-10). These are two different strings on purpose.
    return spokenPromptText(state);
  })();

  const speech = useScriptedSpeech(audioText, {
    onDone: () => {
      if (stateRef.current.phase === "priming") setPrimingDoneFor(stateRef.current.sessionId);
    },
  });

  // AC-19: speaking over a line stops it; the interrupted line is never
  // replayed (useScriptedSpeech.stop clears its timer without bumping
  // generation).
  useBargeIn({ active: speech.playing, onInterrupt: speech.stop });

  // Scene familiarity probe. It only chooses whether to append one sentence;
  // it never writes evidence or blocks the "准备好了" button.
  const [primingNotice, setPrimingNotice] = useState<string | null>(null);
  usePrimingProbe({
    enabled: state.phase === "priming" && primingReady,
    learnerId,
    sessionId: state.sessionId,
    onResult: (result) => {
      if (result === "unfamiliar") {
        setPrimingNotice(PRIMING_UNFAMILIAR_MESSAGE);
        return;
      }
      dispatch({ type: "primingDone", now: Date.now() });
    },
  });

  // The reassurance line is spoken separately: changing the main `audioText`
  // would replay the whole priming script.
  const primingNoticeSpeech = useScriptedSpeech(primingNotice ?? "", {
    auto: false,
    onDone: () => {
      if (primingNotice) dispatch({ type: "primingDone", now: Date.now() });
    },
  });
  const replayPrimingNotice = primingNoticeSpeech.replay;
  useEffect(() => {
    if (primingNotice) replayPrimingNotice();
  }, [primingNotice, replayPrimingNotice]);

  // Leaving priming (manual skip or auto-advance) silences the reassurance line
  // so it cannot overlap the group-intro speech.
  useEffect(() => {
    if (state.phase !== "priming" && primingNotice !== null) setPrimingNotice(null);
  }, [state.phase, primingNotice]);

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
    fallbackLevel: state.fallbackLevel,
    promptStartedAt: state.promptAt,
    onMicUnavailable: () => {
      // AC-25 UX: a denied/unavailable microphone must not trap the learner in
      // the repeat stage. Tell them tapping still works and persist the same
      // repeat_end transition the "我念好了" button uses.
      if (stateRef.current.phase !== "teaching" || stateRef.current.stage !== "icon_guided") {
        return;
      }
      setVoiceNotice(MIC_UNAVAILABLE_MESSAGE);
      submit({ mode: "repeat_end", learner_confirmed: true }, () =>
        dispatch({ type: "repeatDone", now: Date.now() }),
      );
    },
    onResult: (result) => {
      // AC-18: a delay phrase is not an answer. Stay exactly where we are so
      // the learner can finish thinking; nothing is recorded or advanced.
      if (result.wait) {
        setVoiceNotice(result.message ?? "好，我等你。");
        return;
      }

      if (result.ttsSource === "cache") {
        setVoiceNotice(result.spokenText ?? result.message ?? "我们继续，慢慢来。");
      } else if (result.degraded) {
        setVoiceNotice(result.message ?? "我们继续，慢慢来。");
      } else {
        setVoiceNotice(null);
      }

      dispatch({
        type: "voiceAnswer",
        transcript: result.transcript,
        confidence: result.confidence,
        now: Date.now(),
      });
    },
  });

  // A notice is feedback, not a permanent status: clear it so it cannot be
  // mistaken for a broken session.
  useEffect(() => {
    if (voiceNotice === null) return;
    const timer = setTimeout(() => setVoiceNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [voiceNotice]);

  const currentLatency = (): number => Math.max(0, Date.now() - state.promptAt);

  return (
    <SessionStage
      state={state}
      primingReady={primingReady}
      primingNotice={primingNotice}
      listening={voice.listening}
      voiceError={voice.error ?? voiceNotice ?? syncError}
      audioPlaying={speech.playing && (state.phase === "priming" || state.phase === "teaching")}
      onStartPriming={() => dispatch({ type: "primingDone", now: Date.now() })}
      onStartGroup={() =>
        submit({ mode: "start", group_index: state.groupIndex, word_index: 0 }, () =>
          dispatch({ type: "startGroup", now: Date.now() }),
        )
      }
      onRepeatToggle={voice.toggle}
      onRepeatConfirmed={() =>
        submit({ mode: "repeat_end", learner_confirmed: true }, () =>
          dispatch({ type: "repeatDone", now: Date.now() }),
        )
      }
      onSelect={(word) =>
        submit(
          {
            mode: "tap",
            context: "verify",
            selected_word: word,
            response_latency_ms: currentLatency(),
            fallback_level: state.fallbackLevel,
          },
          () => dispatch({ type: "select", word, now: Date.now() }),
        )
      }
      onVoiceConfirm={(accepted) =>
        submit(
          {
            mode: "tap",
            context: "verify",
            selected_word: accepted ? (currentWord(state) ?? "") : "不是",
            response_latency_ms: currentLatency(),
            fallback_level: state.fallbackLevel,
          },
          () => dispatch({ type: "confirmAnswer", accepted, now: Date.now() }),
        )
      }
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
