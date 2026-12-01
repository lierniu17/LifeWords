// Session-end module — persists the end and owns the recap microphone.
//
// The session is ended as soon as the summary appears, not when the recap ends:
// a learner who closes the tab during the recap must not leave the Bridge
// believing they are still in an active session (which would trip the
// one-concurrent-session limit). The end call is idempotent on the server.

import { MAX_TURN_WAIT_MS } from "@app/shared";
import type { Dispatch } from "react";
import { useCallback, useEffect, useRef } from "react";
import { useEndSession } from "../../../api/sessions.ts";
import type { SessionAction, SessionEngineState } from "../../../lib/session-engine-types.ts";
import { recapWord } from "../../../lib/session-selectors.ts";
import { useScriptedSpeech } from "../../../lib/use-scripted-speech.ts";
import { useVoiceCommands } from "../../../lib/use-voice-commands.ts";
import { resolveVoiceWindows } from "../../../lib/voice-window.ts";
import { useVoiceInput } from "../voice-input/index.ts";
import { SessionEnd } from "./SessionEnd.tsx";

export interface SessionEndModuleProps {
  learnerId: string;
  state: SessionEngineState;
  dispatch: Dispatch<SessionAction>;
  onRestart: () => void;
}

export function SessionEndModule({ learnerId, state, dispatch, onRestart }: SessionEndModuleProps) {
  const endSession = useEndSession(learnerId, state.sessionId);
  const submittedFor = useRef<string | null>(null);

  const submitEnd = useCallback(() => {
    if (!state.sessionId) return;
    endSession.mutate({
      reason: state.endReason ?? "completed",
      explicit_fatigue: state.endReason === "ended_early",
    });
  }, [endSession, state.endReason, state.sessionId]);

  useEffect(() => {
    if (!state.sessionId) return;
    if (state.phase !== "summary" && state.phase !== "recap" && state.phase !== "done") return;
    if (submittedFor.current === state.sessionId) return;
    submittedFor.current = state.sessionId;
    submitEnd();
  }, [state.phase, state.sessionId, submitEnd]);

  const speaker = { learnerId, sessionId: state.sessionId };
  const recap = useScriptedSpeech(
    state.litWords.length > 0
      ? `今天点亮了 ${state.litWords.length} 个字：${state.litWords.join("、")}`
      : "",
    { auto: false, speaker },
  );

  // The retained icons are explained by voice: "右下角那个". The summary's
  // replay and the recap's direct exit are the only explicit controls here.
  const summaryInstruction = useScriptedSpeech(
    state.phase === "summary" && state.summaryStep === "grid" ? "想再听一遍，点右下角那个。" : "",
    { speaker },
  );
  const recapInstruction = useScriptedSpeech(
    state.phase === "recap" ? "最后一个字，念不出来也没关系。想直接结束，点右下角那个。" : "",
    { speaker },
  );

  const voice = useVoiceInput({
    learnerId,
    sessionId: state.sessionId,
    context: "recap",
    fallbackTranscript: recapWord(state),
    onResult: () => {
      // AC-21: the closing repeat is never judged and changes nothing.
    },
  });

  // Same mic-window rule as the teaching stage: the mic is held while an
  // instruction or the spoken recap is playing, and released for the static
  // summary/recap that waits for a tap. There is no countdown here, so no
  // command clips are classified; "再听一遍" is the bottom-right icon.
  const agentSpeaking = summaryInstruction.playing || recapInstruction.playing || recap.playing;
  const voiceWindows = resolveVoiceWindows({ agentSpeaking, autoWindowActive: false });

  useVoiceCommands({
    enabled: voiceWindows.mic,
    commandsActive: voiceWindows.commands,
    suspended: voice.listening,
    learnerId,
    sessionId: state.sessionId,
    context: state.phase === "recap" ? "recap" : "summary",
    onCommand: () => {
      // Commands are muted outside the countdown windows.
    },
  });

  // AC-21 / BOT-1: a learner who says nothing at the closing repeat is not
  // trapped. After the same 15s cap the turn-taking rules use, the session
  // closes by itself; the recap never changes the lit set either way.
  useEffect(() => {
    if (state.phase !== "recap" || voice.listening) return;
    const timer = setTimeout(() => dispatch({ type: "recapDone" }), MAX_TURN_WAIT_MS);
    return () => clearTimeout(timer);
  }, [dispatch, state.phase, voice.listening]);

  const endError = endSession.error instanceof Error ? endSession.error.message : null;

  return (
    <SessionEnd
      state={state}
      recapListening={voice.listening}
      recapVoiceError={voice.error}
      endError={endError}
      onShowGrid={() => dispatch({ type: "showGrid" })}
      onShowRecap={() => dispatch({ type: "showRecap" })}
      onRecapToggle={voice.toggle}
      onRecapEnd={() => dispatch({ type: "recapDone" })}
      onRestart={onRestart}
      onReplay={recap.replay}
      onRetryEnd={submitEnd}
    />
  );
}
