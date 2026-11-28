// Barge-in detector (AC-19).
//
// The pure rule lives in @app/shared (`evaluatePlaybackInterruption`); this hook
// is the thin browser side that supplies "how long has the learner been
// speaking continuously". While a scripted line is playing it opens a short
// microphone tap, samples RMS from an AnalyserNode, and fires `onInterrupt` once
// the continuous-voice duration passes the shared 300ms threshold.
//
// It is deliberately silent on failure: a denied microphone or an audio engine
// that will not start must not block the lesson. The learner simply keeps
// hearing the full line, which is the same behaviour as before this hook
// existed. No audio is recorded, stored or sent anywhere — the analyser reads
// levels and drops the samples (AC-29).

import { evaluatePlaybackInterruption } from "@app/shared";
import { useEffect, useRef } from "react";
import { acquireMicStream, releaseMicStream } from "../voice/capture.ts";

/** Quiet-room speech sits well above this; laptop fans and room hum sit below. */
const VOICE_RMS_THRESHOLD = 0.035;
/** How often the level is sampled. 40ms is fine-grained enough for a 300ms rule. */
const SAMPLE_INTERVAL_MS = 40;

export interface UseBargeInOptions {
  /** Only listen while the system is actually speaking. */
  active: boolean;
  onInterrupt: () => void;
}

export function useBargeIn({ active, onInterrupt }: UseBargeInOptions): void {
  const onInterruptRef = useRef(onInterrupt);
  onInterruptRef.current = onInterrupt;

  useEffect(() => {
    if (!active) return;
    if (typeof navigator === "undefined") return;
    if (typeof navigator.mediaDevices?.getUserMedia !== "function") return;

    let cancelled = false;
    let holdingMic = false;
    let context: AudioContext | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;

    const cleanup = (): void => {
      cancelled = true;
      if (timer !== null) clearInterval(timer);
      timer = null;
      if (holdingMic) {
        releaseMicStream();
        holdingMic = false;
      }
      if (context) {
        void context.close().catch(() => {});
        context = null;
      }
    };

    const listen = async (): Promise<void> => {
      try {
        const stream = await acquireMicStream();
        holdingMic = true;
        if (cancelled) {
          cleanup();
          return;
        }

        context = new AudioContext();
        await context.resume().catch(() => {});
        const source = context.createMediaStreamSource(stream);
        const analyser = context.createAnalyser();
        analyser.fftSize = 1024;
        source.connect(analyser);

        const samples = new Float32Array(analyser.fftSize);
        let voiceStartedAt: number | null = null;
        let interrupted = false;

        timer = setInterval(() => {
          if (cancelled || interrupted) return;
          analyser.getFloatTimeDomainData(samples);

          let sum = 0;
          for (const sample of samples) sum += sample * sample;
          const rms = Math.sqrt(sum / samples.length);

          const now = performance.now();
          if (rms >= VOICE_RMS_THRESHOLD) {
            voiceStartedAt ??= now;
            const decision = evaluatePlaybackInterruption({
              isPlaying: true,
              continuousVoiceMs: now - voiceStartedAt,
            });
            if (decision.action === "stop") {
              interrupted = true;
              onInterruptRef.current();
            }
          } else {
            voiceStartedAt = null;
          }
        }, SAMPLE_INTERVAL_MS);
      } catch {
        // No microphone or no audio engine: leave playback untouched.
        cleanup();
      }
    };

    void listen();

    return cleanup;
  }, [active]);
}
