// Auto-advance with a pause/resume window.
//
// The learner does not confirm progression by reading a button. Each step arms
// a timer; the voice-command listener can pause it ("等一下"), and resuming
// continues with the REMAINING time rather than restarting. `key` identifies
// the step, so a new word/group/phase always starts a fresh full window.
//
// The paused UI deliberately shows no countdown: numbers ticking down are
// unreadable for the target learner.

import { useEffect, useRef } from "react";

export interface AutoAdvanceTimers {
  setTimeout: (handler: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
  now: () => number;
}

const DEFAULT_TIMERS: AutoAdvanceTimers = {
  setTimeout: (handler, ms) => setTimeout(handler, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  now: () => Date.now(),
};

export interface UseAutoAdvanceOptions {
  /** Identity of the current step; changing it resets the full duration. */
  key: string;
  durationMs: number;
  enabled: boolean;
  paused: boolean;
  onAdvance: () => void;
  /** Injected by the story harness; production uses the browser clock. */
  timers?: AutoAdvanceTimers;
}

interface TimerState {
  key: string;
  durationMs: number;
  remainingMs: number;
}

export function useAutoAdvance(options: UseAutoAdvanceOptions): void {
  const { key, durationMs, enabled, paused, timers = DEFAULT_TIMERS } = options;
  const onAdvanceRef = useRef(options.onAdvance);
  onAdvanceRef.current = options.onAdvance;
  const stateRef = useRef<TimerState>({ key, durationMs, remainingMs: durationMs });
  const timerRef = useRef<unknown>(null);
  const deadlineRef = useRef(0);

  useEffect(() => {
    const clear = (): void => {
      if (timerRef.current !== null) timers.clearTimeout(timerRef.current);
      timerRef.current = null;
    };

    let state = stateRef.current;
    if (state.key !== key || state.durationMs !== durationMs) {
      clear();
      deadlineRef.current = 0;
      state = { key, durationMs, remainingMs: durationMs };
      stateRef.current = state;
    }

    if (!enabled) {
      clear();
      deadlineRef.current = 0;
      return;
    }

    if (paused) {
      // The effect cleanup may already have cleared the timer; the deadline is
      // what preserves the remaining time across pause/resume.
      if (deadlineRef.current > 0) {
        state.remainingMs = Math.max(0, deadlineRef.current - timers.now());
        deadlineRef.current = 0;
      }
      clear();
      return;
    }

    if (state.remainingMs <= 0) {
      clear();
      onAdvanceRef.current();
      return;
    }

    const wait = state.remainingMs;
    deadlineRef.current = timers.now() + wait;
    timerRef.current = timers.setTimeout(() => {
      timerRef.current = null;
      deadlineRef.current = 0;
      state.remainingMs = 0;
      onAdvanceRef.current();
    }, wait);

    return clear;
  }, [durationMs, enabled, key, paused, timers]);
}
