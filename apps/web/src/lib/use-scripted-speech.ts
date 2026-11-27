// Speak one scripted line, with a timer fallback.
//
// The provider is undecided, so this uses the browser's speechSynthesis when it
// exists and always arms the deterministic estimate from playback.ts. Whichever
// finishes first wins, which means:
//   * a headless browser without speech still gets the AC-3 ordering (the
//     priming card cannot advance before its line is "done");
//   * a real browser gets actual audio when it can, without a second code path
//     in the UI.
//
// Only scripted teaching lines go through here. Improvised turns are the
// Bridge's job once a provider is chosen.
//
// Barge-in (AC-19): `stop()` silences the current line immediately. It also
// counts as "done" for ordering purposes — the learner interrupted because they
// did not want to keep listening, so the screen must not stay locked waiting for
// a line that will never finish. The script is NOT replayed: stop() does not
// bump the generation counter, and the effect only re-runs when the text or the
// generation changes.

import { useCallback, useEffect, useRef, useState } from "react";
import { estimateSpeechMs } from "./playback.ts";

export interface ScriptedSpeech {
  playing: boolean;
  replay: () => void;
  /** Stop the current line now (barge-in). Safe to call when nothing plays. */
  stop: () => void;
}

export function useScriptedSpeech(
  text: string,
  options: { onDone?: () => void; auto?: boolean } = {},
): ScriptedSpeech {
  const [playing, setPlaying] = useState(false);
  const [generation, setGeneration] = useState(0);
  const onDoneRef = useRef(options.onDone);
  onDoneRef.current = options.onDone;
  const auto = options.auto ?? true;
  const stopRef = useRef<() => void>(() => {});

  useEffect(() => {
    // `generation === 0` is the first render. With auto off, only an explicit
    // replay (which bumps generation) speaks.
    if ((!auto && generation === 0) || text.trim().length === 0) {
      stopRef.current = () => {};
      return;
    }

    let cancelled = false;
    let finished = false;
    setPlaying(true);

    const finish = (): void => {
      if (cancelled || finished) return;
      finished = true;
      setPlaying(false);
      onDoneRef.current?.();
    };

    const timer = setTimeout(finish, estimateSpeechMs(text));

    let utterance: SpeechSynthesisUtterance | null = null;
    const synth = typeof window === "undefined" ? undefined : window.speechSynthesis;
    if (synth && typeof SpeechSynthesisUtterance !== "undefined") {
      try {
        utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = "zh-CN";
        utterance.onend = finish;
        synth.speak(utterance);
      } catch {
        utterance = null;
      }
    }

    // Barge-in path. Calling finish() keeps the state machine moving (the
    // priming card unlocks) while the generation counter stays put, so the
    // unfinished line cannot restart on its own.
    stopRef.current = () => {
      if (cancelled || finished) return;
      clearTimeout(timer);
      if (utterance && synth) {
        try {
          synth.cancel();
        } catch {
          // Some engines throw if cancel() races speak(); the timer is already
          // cleared, so the line still stops.
        }
      }
      finish();
    };

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (utterance && synth) synth.cancel();
      stopRef.current = () => {};
    };
  }, [auto, text, generation]);

  const replay = useCallback(() => {
    setGeneration((value) => value + 1);
  }, []);

  const stop = useCallback(() => {
    stopRef.current();
  }, []);

  return { playing, replay, stop };
}
