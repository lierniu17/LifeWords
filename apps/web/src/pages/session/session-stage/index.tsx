// Session-stage module — effects and voice wiring for the teaching card.
//
// The reducer is pure; this file is where the impure parts live: the microphone,
// scripted playback, the feedback dwell timer and the 20-minute clock. It renders
// exactly one presentational component.

import { MAX_TURN_WAIT_MS } from "@app/shared";
import type { Dispatch } from "react";
import { useEffect, useRef, useState } from "react";
import { type SessionTurnInput, useSubmitTurn } from "../../../api/sessions.ts";
import type { VoiceCommand } from "../../../api/voice-command.ts";
import type { SessionAction, SessionEngineState } from "../../../lib/session-engine-types.ts";
import { sessionLimitReached } from "../../../lib/session-persistence.ts";
import { currentWord, spokenPromptText } from "../../../lib/session-selectors.ts";
import { useAutoAdvance } from "../../../lib/use-auto-advance.ts";
import { useBargeIn } from "../../../lib/use-barge-in.ts";
import { useInterruptBrake } from "../../../lib/use-interrupt-brake.ts";
import { usePrimingProbe } from "../../../lib/use-priming-probe.ts";
import { useScriptedSpeech } from "../../../lib/use-scripted-speech.ts";
import { useVoiceCommands } from "../../../lib/use-voice-commands.ts";
import { resolveVoiceWindows } from "../../../lib/voice-window.ts";
import { MIC_UNAVAILABLE_MESSAGE } from "../../../voice/mic-permission.ts";
import { useVoiceInput } from "../voice-input/index.ts";
import { SessionStage } from "./SessionStage.tsx";

export interface SessionStageModuleProps {
  learnerId: string;
  state: SessionEngineState;
  dispatch: Dispatch<SessionAction>;
}

/**
 * The "对了" card stays until its own line has been spoken, plus a beat to take
 * it in. A fixed 900ms cut the line off and the card was gone before an older
 * learner had looked at it. The cap only guards a line that never reports done.
 */
const FEEDBACK_AFTER_LINE_MS = 800;
const FEEDBACK_MAX_DWELL_MS = 6_000;
const PRIMING_UNFAMILIAR_MESSAGE = "不着急，我们慢慢来";
const BRAKE_MESSAGE = "好，我等你";
/**
 * Silence before the repeat stage moves on. The spec asks for 8s and says to
 * reuse MAX_TURN_WAIT_MS; that constant is currently 15s, so this is the
 * spec's 8s bounded by the existing turn-wait cap (no parallel timing system).
 */
const REPEAT_SILENCE_MS = Math.min(MAX_TURN_WAIT_MS, 8_000);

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
  const [primingProbeDone, setPrimingProbeDone] = useState(false);
  const [primingNotice, setPrimingNotice] = useState<string | null>(null);
  const [primingNoticeDone, setPrimingNoticeDone] = useState(false);
  const [micUnavailable, setMicUnavailable] = useState(false);
  const [manualAdvance, setManualAdvance] = useState(false);
  const [brakePaused, setBrakePaused] = useState(false);
  const [brakeNotice, setBrakeNotice] = useState<string | null>(null);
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
    // first would let the priming 3s window start before the real line finished
    // (AC-3). The card stays still while this is empty.
    if (state.phase === "priming") return state.primingText ?? "";
    if (state.phase === "group_intro") {
      const base = `第 ${state.groupIndex} 组，${state.groupIndex === 1 ? "三个" : "四个"}字。`;
      return state.groupIndex === 1 ? `${base} 累了就点右下角那个。` : base;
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

  const speaker = { learnerId, sessionId: state.sessionId };
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const speech = useScriptedSpeech(audioText, {
    speaker,
    onDone: () => {
      const current = stateRef.current;
      if (current.phase === "priming") setPrimingDoneFor(current.sessionId);
      if (current.phase === "teaching" && current.view === "feedback") {
        if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = setTimeout(() => {
          dispatch({ type: "feedbackDone", now: Date.now() });
        }, FEEDBACK_AFTER_LINE_MS);
      }
    },
  });

  const interrupt = useInterruptBrake();

  // AC-19: speaking over a line stops it; the interrupted line is never
  // replayed (useScriptedSpeech.stop clears its timer without bumping
  // generation). Stopping is not enough: the learner asked for time, so the
  // progression pauses too, and the post-interrupt grace opens the classifier.
  const handleBargeIn = (): void => {
    interrupt.onBargeIn();
    speech.stop();
  };
  useBargeIn({ active: speech.playing, onInterrupt: handleBargeIn });

  // Scene familiarity probe. It only chooses whether to append one sentence;
  // it never writes evidence and never blocks the auto-advance.
  usePrimingProbe({
    enabled: state.phase === "priming" && primingReady && !primingProbeDone,
    learnerId,
    sessionId: state.sessionId,
    onResult: (result) => {
      setPrimingProbeDone(true);
      if (result === "unfamiliar") {
        setPrimingNotice(PRIMING_UNFAMILIAR_MESSAGE);
        return;
      }
      if (result === "unavailable") setMicUnavailable(true);
    },
  });

  // The reassurance line is spoken separately: changing the main `audioText`
  // would replay the whole priming script. Only after it finishes does the
  // 3-second auto-advance window start.
  const primingNoticeSpeech = useScriptedSpeech(primingNotice ?? "", {
    speaker,
    auto: false,
    onDone: () => {
      if (primingNotice) setPrimingNoticeDone(true);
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

  // Correct-answer feedback dismisses itself once its line is done (see the
  // speech onDone above); wrong answers stay on the fallback screen until the
  // learner acts. This effect only holds the cap and cleans up on leaving.
  useEffect(() => {
    if (state.view !== "feedback") return;
    const cap = setTimeout(() => {
      dispatch({ type: "feedbackDone", now: Date.now() });
    }, FEEDBACK_MAX_DWELL_MS);
    return () => {
      clearTimeout(cap);
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    };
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

  const advancePriming = (): void => dispatch({ type: "primingDone", now: Date.now() });
  const startGroup = (): void =>
    submit({ mode: "start", group_index: state.groupIndex, word_index: 0 }, () =>
      dispatch({ type: "startGroup", now: Date.now() }),
    );
  const finishRepeat = (): void =>
    submit({ mode: "repeat_end", learner_confirmed: true }, () =>
      dispatch({ type: "repeatDone", now: Date.now() }),
    );
  const continueWord = (): void => dispatch({ type: "continueAfterWord", now: Date.now() });
  const continueStruggling = (): void =>
    dispatch({ type: "continueAfterStruggling", now: Date.now() });
  const clearBrake = (): void => {
    setBrakePaused(false);
    setBrakeNotice(null);
  };

  const voice = useVoiceInput({
    learnerId,
    sessionId: state.sessionId,
    context: state.stage === "icon_guided" ? "repeat" : "verify",
    fallbackTranscript: currentWord(state) ?? "",
    fallbackLevel: state.fallbackLevel,
    consecutiveMisses: state.consecutiveMisses,
    promptStartedAt: state.promptAt,
    onMicUnavailable: () => {
      // AC-25 UX: a denied/unavailable microphone must not trap the learner in
      // the repeat stage. Tell them tapping still works and persist the same
      // repeat_end transition the text button used to.
      setMicUnavailable(true);
      if (stateRef.current.phase !== "teaching" || stateRef.current.stage !== "icon_guided") {
        return;
      }
      setVoiceNotice(MIC_UNAVAILABLE_MESSAGE);
      finishRepeat();
    },
    onResult: (result) => {
      // AC-18: a delay phrase is not an answer. Stay exactly where we are so
      // the learner can finish thinking; the auto-advance stays paused.
      if (result.wait) {
        setBrakePaused(true);
        setBrakeNotice(BRAKE_MESSAGE);
        return;
      }

      clearBrake();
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

  // Which step is currently on an auto-advance clock? Every progression step,
  // including the pre-existing 2-second group-end card, shares this one, so a
  // spoken 「等一下」 pauses whatever is running. The intro, repeat and group-end
  // clocks wait for their spoken line; the two brief 900ms panes start at once.
  const primingCanAdvance =
    primingReady && primingProbeDone && (!primingNotice || primingNoticeDone);
  const autoStep = (() => {
    if (state.phase === "priming" && primingCanAdvance) {
      return {
        key: `priming-${state.sessionId}`,
        duration: 3_000,
        action: advancePriming,
      };
    }
    if (state.phase === "group_intro") {
      return {
        key: `intro-${state.sessionId}-${state.groupIndex}`,
        duration: 3_000,
        action: startGroup,
        pausedExtra: speech.playing,
      };
    }
    if (state.phase === "group_complete") {
      return {
        key: `group-${state.sessionId}-${state.groupIndex}`,
        duration: 2_000,
        action: () => dispatch({ type: "continueAfterGroup", now: Date.now() }),
        pausedExtra: speech.playing,
      };
    }
    if (state.phase === "teaching" && state.view === "main" && state.stage === "icon_guided") {
      return {
        key: `repeat-${state.sessionId}-${state.groupIndex}-${state.wordIndex}`,
        duration: REPEAT_SILENCE_MS,
        action: finishRepeat,
        pausedExtra: voice.listening || speech.playing,
      };
    }
    if (state.phase === "teaching" && state.view === "word_complete") {
      return {
        key: `word-${state.sessionId}-${state.groupIndex}-${state.wordIndex}`,
        duration: 900,
        action: continueWord,
      };
    }
    if (state.phase === "teaching" && state.view === "struggling") {
      return {
        key: `struggling-${state.sessionId}-${state.groupIndex}-${state.wordIndex}`,
        duration: 900,
        action: continueStruggling,
      };
    }
    return null;
  })();

  // Mic window = agent speaking OR a countdown running. It is one acquisition:
  // the speech→countdown handoff never releases the stream, so the mic
  // indicator does not blink and a "等一下" said at the boundary is still
  // heard. The classifier itself runs only in the countdown; during agent
  // speech the mic is held for AC-19 and muted for commands, so the agent's
  // own teaching line cannot become a command.
  const agentSpeaking = speech.playing || primingNoticeSpeech.playing;
  const autoWindowActive = autoStep !== null && !manualAdvance;
  const voiceWindows = resolveVoiceWindows({
    agentSpeaking,
    autoWindowActive,
    postInterrupt: interrupt.postInterrupt,
  });

  useVoiceCommands({
    enabled: voiceWindows.mic,
    commandsActive: voiceWindows.commands,
    suspended: voice.listening || (state.phase === "priming" && primingReady && !primingProbeDone),
    learnerId,
    sessionId: state.sessionId,
    context: "session",
    onVoiceActive: interrupt.onVoiceActive,
    onVoiceEnd: interrupt.onVoiceEnd,
    onCommand: (command: VoiceCommand) => {
      if (command === "wait") {
        interrupt.onWait();
        setBrakePaused(true);
        setBrakeNotice(BRAKE_MESSAGE);
        return;
      }
      interrupt.onOther();
      clearBrake();
      if (command === "fatigue") dispatch({ type: "fatigue", now: Date.now() });
      // "replay" has no target in the teaching stage; the summary owns it.
    },
  });

  const durationScale = micUnavailable ? 2 : 1;

  useAutoAdvance({
    key: autoStep?.key ?? "idle",
    durationMs: (autoStep?.duration ?? 0) * durationScale,
    enabled: autoWindowActive,
    paused: brakePaused || interrupt.voiceActive || (autoStep?.pausedExtra ?? false),
    onAdvance: autoStep?.action ?? (() => {}),
  });

  const advanceNow = (): void => {
    if (!autoStep) return;
    setManualAdvance(true);
    clearBrake();
    autoStep.action();
  };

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
      primingNotice={primingNotice}
      brakeNotice={brakeNotice}
      showManualAdvance={autoStep !== null && (micUnavailable || manualAdvance)}
      listening={voice.listening}
      voiceError={voice.error ?? voiceNotice ?? syncError}
      audioPlaying={speech.playing && (state.phase === "priming" || state.phase === "teaching")}
      onManualAdvance={advanceNow}
      onRepeatToggle={() => {
        clearBrake();
        voice.toggle();
      }}
      onSelect={(word) => {
        clearBrake();
        submit(
          {
            mode: "tap",
            context: "verify",
            selected_word: word,
            response_latency_ms: currentLatency(),
            fallback_level: state.fallbackLevel,
          },
          () => dispatch({ type: "select", word, now: Date.now() }),
        );
      }}
      onVoiceConfirm={(accepted) => {
        clearBrake();
        submit(
          {
            mode: "tap",
            context: "verify",
            selected_word: accepted ? (currentWord(state) ?? "") : "不是",
            response_latency_ms: currentLatency(),
            fallback_level: state.fallbackLevel,
          },
          () => dispatch({ type: "confirmAnswer", accepted, now: Date.now() }),
        );
      }}
      onContinueAfterGroup={() => dispatch({ type: "continueAfterGroup", now: Date.now() })}
      onResume={() => dispatch({ type: "resume", groupIndex: state.groupIndex, now: Date.now() })}
      onFatigue={() => {
        clearBrake();
        dispatch({ type: "fatigue", now: Date.now() });
      }}
    />
  );
}
