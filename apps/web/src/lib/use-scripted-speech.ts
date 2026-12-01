// Speak one scripted line, with a timer fallback.
//
// Two voices, one code path for the UI:
//   * with a `speaker` (learner + session), the line is first requested from the
//     Bridge TTS so the whole session uses the provider voice. The real audio's
//     own duration drives the safety timer once its metadata is known;
//   * without one, or whenever the provider voice is not available (stub mode
//     answers 204, a failed request, a slow request, autoplay refused), the
//     browser's speechSynthesis speaks it and the deterministic estimate from
//     playback.ts is armed. Whichever finishes first wins, so a headless
//     browser without speech still gets the AC-3 ordering (the priming card
//     cannot advance before its line is "done").
//
// Only scripted teaching lines go through here. Improvised turns are the
// Bridge's job once the LLM is wired in.
//
// Barge-in (AC-19): `stop()` silences the current line immediately. It also
// counts as "done" for ordering purposes — the learner interrupted because they
// did not want to keep listening, so the screen must not stay locked waiting for
// a line that will never finish. The script is NOT replayed: stop() does not
// bump the generation counter, and the effect only re-runs when the text or the
// generation changes.

import { useCallback, useEffect, useRef, useState } from "react";
import { postSpeech } from "../api/speech.ts";
import { createLineAudioLoader, type LineAudioLoader } from "./line-audio.ts";
import { estimateSpeechMs } from "./playback.ts";

/** How long to wait for the provider voice before the browser speaks instead. */
export const PROVIDER_WAIT_MS = 3_000;
/** Slack past the audio's reported duration before the timer forces "done". */
export const PROVIDER_GRACE_MS = 1_500;

export interface ScriptedSpeech {
  playing: boolean;
  replay: () => void;
  /** Stop the current line now (barge-in). Safe to call when nothing plays. */
  stop: () => void;
}

export interface SpeechSpeaker {
  learnerId: string;
  /** Null before the session exists; the browser voice is used meanwhile. */
  sessionId: string | null;
}

// One loader per session: the request is gated on the session pair, while the
// cached audio itself only depends on the text.
let current: { key: string; loader: LineAudioLoader } | null = null;

function loaderFor(learnerId: string, sessionId: string): LineAudioLoader {
  const key = `${learnerId}:${sessionId}`;
  if (current?.key !== key) {
    current = {
      key,
      loader: createLineAudioLoader((text) => postSpeech({ learnerId, sessionId, text })),
    };
  }
  return current.loader;
}

export function useScriptedSpeech(
  text: string,
  options: { onDone?: () => void; auto?: boolean; speaker?: SpeechSpeaker } = {},
): ScriptedSpeech {
  const [playing, setPlaying] = useState(false);
  const [generation, setGeneration] = useState(0);
  const onDoneRef = useRef(options.onDone);
  onDoneRef.current = options.onDone;
  const auto = options.auto ?? true;
  const stopRef = useRef<() => void>(() => {});
  // A ref, not an effect dependency: the session id arriving mid-line must not
  // replay the line. It only decides the voice of the next line spoken.
  const speakerRef = useRef(options.speaker);
  speakerRef.current = options.speaker;

  useEffect(() => {
    // `generation === 0` is the first render. With auto off, only an explicit
    // replay (which bumps generation) speaks.
    if ((!auto && generation === 0) || text.trim().length === 0) {
      stopRef.current = () => {};
      return;
    }

    let cancelled = false;
    let finished = false;
    let mode: "waiting" | "provider" | "browser" = "waiting";
    let timer: ReturnType<typeof setTimeout> | undefined;
    let silence = (): void => {};
    let releaseUrl = (): void => {};
    setPlaying(true);

    const finish = (): void => {
      if (cancelled || finished) return;
      finished = true;
      setPlaying(false);
      onDoneRef.current?.();
    };

    const arm = (ms: number, then: () => void = finish): void => {
      clearTimeout(timer);
      timer = setTimeout(then, ms);
    };

    const speakWithBrowser = (): void => {
      if (cancelled || finished || mode === "browser") return;
      silence();
      mode = "browser";
      arm(estimateSpeechMs(text));
      const synth = typeof window === "undefined" ? undefined : window.speechSynthesis;
      if (!synth || typeof SpeechSynthesisUtterance === "undefined") return;
      try {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = "zh-CN";
        utterance.onend = finish;
        synth.speak(utterance);
        silence = () => {
          try {
            synth.cancel();
          } catch {
            // Some engines throw if cancel() races speak(); the timer still
            // moves the line along.
          }
        };
      } catch {
        // No utterance; the estimate timer alone ends the line.
      }
    };

    const speakWithProvider = (audio: Blob): void => {
      mode = "provider";
      const url = URL.createObjectURL(audio);
      releaseUrl = () => URL.revokeObjectURL(url);
      const element = new Audio(url);
      silence = () => element.pause();
      arm(estimateSpeechMs(text) + PROVIDER_GRACE_MS);
      element.onloadedmetadata = () => {
        if (Number.isFinite(element.duration) && element.duration > 0) {
          arm(element.duration * 1000 + PROVIDER_GRACE_MS);
        }
      };
      element.onended = finish;
      element.onerror = speakWithBrowser;
      // Autoplay policy can refuse; the browser voice is the same fallback.
      element.play().catch(speakWithBrowser);
    };

    const learnerId = speakerRef.current?.learnerId;
    const sessionId = speakerRef.current?.sessionId;
    if (!learnerId || !sessionId) {
      speakWithBrowser();
    } else {
      arm(PROVIDER_WAIT_MS, speakWithBrowser);
      void loaderFor(learnerId, sessionId)
        .load(text)
        .then((audio) => {
          if (cancelled || finished || mode !== "waiting") return;
          if (audio) speakWithProvider(audio);
          else speakWithBrowser();
        });
    }

    // Barge-in path. Calling finish() keeps the state machine moving (the
    // priming card unlocks) while the generation counter stays put, so the
    // unfinished line cannot restart on its own.
    stopRef.current = () => {
      if (cancelled || finished) return;
      clearTimeout(timer);
      silence();
      finish();
    };

    return () => {
      cancelled = true;
      clearTimeout(timer);
      silence();
      releaseUrl();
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
