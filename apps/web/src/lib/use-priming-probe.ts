// One familiarity probe during scene_priming (PRD: ask, then slow the priming
// if the learner is not used to phone calls).
//
// The learner does not press anything: once the priming line has finished, the
// microphone opens for one 8-second window, the clip goes to the Bridge's
// narrow probe endpoint, and the result only chooses whether to append one
// reassurance sentence. A denied or unavailable microphone skips the probe and
// lets the lesson start — it never blocks and never shows an error.
//
// The probe window is fixed at 8s; leaving the stage cancels the recording and
// releases the microphone, so no confirmation control is needed.

import { useEffect, useRef } from "react";
import { postPrimingIntent } from "../api/priming-intent.ts";
import { type Recording, startRecording } from "../voice/capture.ts";

export type PrimingProbeResult = "familiar" | "unfamiliar" | "unavailable";

/** PRD / coordinator: no input for 8 seconds defaults to unfamiliar. */
export const PRIMING_PROBE_WINDOW_MS = 8_000;

export interface UsePrimingProbeOptions {
  enabled: boolean;
  learnerId: string;
  sessionId: string | null;
  onResult: (result: PrimingProbeResult) => void;
}

export function usePrimingProbe(options: UsePrimingProbeOptions): void {
  const onResultRef = useRef(options.onResult);
  onResultRef.current = options.onResult;
  const { enabled, learnerId, sessionId } = options;

  useEffect(() => {
    if (!enabled || !sessionId) return;

    let cancelled = false;
    let settled = false;
    let recording: Recording | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const settle = (result: PrimingProbeResult): void => {
      if (cancelled || settled) return;
      settled = true;
      onResultRef.current(result);
    };

    const run = async (): Promise<void> => {
      let opened: Recording;
      try {
        opened = await startRecording();
      } catch {
        // Denied/unsupported mic: skip the probe and start the lesson.
        settle("unavailable");
        return;
      }
      if (cancelled) {
        opened.cancel();
        return;
      }
      recording = opened;

      timer = setTimeout(() => {
        const current = recording;
        recording = null;
        if (!current) {
          settle("unavailable");
          return;
        }
        void (async () => {
          try {
            const audio = await current.stop();
            if (cancelled) return;
            const response = await postPrimingIntent({
              learnerId,
              sessionId,
              audioBase64: audio.base64,
              mimeType: audio.mimeType,
            });
            if (cancelled) return;
            settle(response.familiar ? "familiar" : "unfamiliar");
          } catch {
            // STT/network failure is an unclear answer, not a stuck screen.
            settle("unfamiliar");
          }
        })();
      }, PRIMING_PROBE_WINDOW_MS);
    };

    void run();

    return () => {
      cancelled = true;
      if (timer !== null) clearTimeout(timer);
      timer = null;
      recording?.cancel();
      recording = null;
    };
  }, [enabled, learnerId, sessionId]);
}
