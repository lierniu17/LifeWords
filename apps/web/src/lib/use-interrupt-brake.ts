// The pause that starts when the learner talks over the agent.
//
// The most natural "等一下" is said WHILE the agent is speaking. The barge-in
// hook stops playback on that voice, but stopping the line must also hold the
// progression: otherwise the countdown starts and three seconds later the
// screen advances even though the learner just asked for time.
//
// On a barge-in:
//   * `voiceActive` becomes true immediately (the auto-advance pauses);
//   * a 2.5s grace window opens in which the command classifier hears the
//     now-silent room. "等一下"/"我看看" turns into the caller's sticky brake;
//     anything else lets the grace expire, releasing `voiceActive` so the
//     countdown resumes with its REMAINING time (the auto-advance hook keeps it).
//
// The agent's own line never reaches the classifier: the command VAD stays off
// while `agentSpeaking` (see voice-window.ts). The grace only listens after the
// interruption has silenced the agent.

import { useCallback, useEffect, useRef, useState } from "react";

/** 2.5s per the interaction spec. */
export const INTERRUPT_GRACE_MS = 2_500;

export interface InterruptBrakeTimers {
  setTimeout: (handler: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
}

const DEFAULT_TIMERS: InterruptBrakeTimers = {
  setTimeout: (handler, ms) => setTimeout(handler, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export interface UseInterruptBrakeOptions {
  graceMs?: number;
  /** Injected by the story harness; production uses the browser clock. */
  timers?: InterruptBrakeTimers;
}

export interface InterruptBrake {
  /** Pause the auto-advance (barge-in or an in-flight command). */
  voiceActive: boolean;
  /** The 2.5s post-barge-in window: mic open and commands classified. */
  postInterrupt: boolean;
  /** The learner talked over the agent; playback is about to stop. */
  onBargeIn: () => void;
  /** Speech detected in the ordinary countdown window. */
  onVoiceActive: () => void;
  /** The command listener closed without a usable result. */
  onVoiceEnd: () => void;
  /** A "wait" command arrived: the caller sets the sticky brake. */
  onWait: () => void;
  /** A non-wait command arrived; release immediately unless in the grace. */
  onOther: () => void;
}

export function useInterruptBrake(options: UseInterruptBrakeOptions = {}): InterruptBrake {
  const graceMs = options.graceMs ?? INTERRUPT_GRACE_MS;
  const timers = options.timers ?? DEFAULT_TIMERS;
  const [voiceActive, setVoiceActive] = useState(false);
  const [postInterrupt, setPostInterrupt] = useState(false);
  const postInterruptRef = useRef(false);
  postInterruptRef.current = postInterrupt;
  const timerRef = useRef<unknown>(null);

  const clearTimer = useCallback((): void => {
    if (timerRef.current !== null) {
      timers.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, [timers]);

  const onBargeIn = useCallback((): void => {
    setVoiceActive(true);
    setPostInterrupt(true);
    clearTimer();
    timerRef.current = timers.setTimeout(() => {
      timerRef.current = null;
      setPostInterrupt(false);
      setVoiceActive(false);
    }, graceMs);
  }, [clearTimer, graceMs, timers]);

  const onVoiceActive = useCallback((): void => setVoiceActive(true), []);

  const onVoiceEnd = useCallback((): void => {
    // Inside the grace the pause belongs to the barge-in timer, not the
    // listener's lifecycle; a push-to-talk suspension must not cancel it.
    if (!postInterruptRef.current) setVoiceActive(false);
  }, []);

  const onWait = useCallback((): void => {
    clearTimer();
    setPostInterrupt(false);
    setVoiceActive(false);
  }, [clearTimer]);

  const onOther = useCallback((): void => {
    if (!postInterruptRef.current) setVoiceActive(false);
  }, []);

  useEffect(
    () => () => {
      if (timerRef.current !== null) timers.clearTimeout(timerRef.current);
      timerRef.current = null;
    },
    [timers],
  );

  return { voiceActive, postInterrupt, onBargeIn, onVoiceActive, onVoiceEnd, onWait, onOther };
}
