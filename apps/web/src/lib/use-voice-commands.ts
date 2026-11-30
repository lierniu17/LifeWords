// Voice-command listener: the brake ("等一下"), the fatigue exit and the
// spoken replay.
//
// The caller owns the windows (see `voice-window.ts`): the mic is acquired only
// while the agent speaks or an auto-advance countdown runs. During agent speech
// the mic is HELD but the VAD is off — the barge-in hook owns interruption and
// the agent's own teaching line must never be classified as a command. The
// classifier runs only in the silent countdown window, the window in which
// "等一下" can brake.
//
// It is an event listener, not a turn: the analyser looks for energy in the
// speech band (500–3000 Hz), records only when someone actually speaks, and
// posts one short clip to the Bridge's pure classifier. The E2E fake device is
// a 220 Hz tone; starting the band at 500 Hz keeps its leakage out, so the tone
// never triggers a command clip.
//
// While it hears speech it immediately calls `onVoiceActive`; the caller pauses
// any auto-advance timer at that moment, before the STT result arrives. A
// "wait" result keeps the pause; "none" resumes; "fatigue"/"replay" are actions.
// The listener is closed while the push-to-talk recorder owns the mic.

import { useCallback, useEffect, useRef } from "react";
import { postVoiceCommand, type VoiceCommand } from "../api/voice-command.ts";
import { acquireMicStream, encodeForUpload, releaseMicStream } from "../voice/capture.ts";

const SPEECH_BAND_HZ = { low: 500, high: 3000 } as const;
/** 0–255 byte-frequency average; a single 220 Hz tone stays below this. */
const BAND_THRESHOLD = 40;
const SAMPLE_INTERVAL_MS = 50;
const VOICE_START_MS = 200;
const SILENCE_END_MS = 1_200;
const MAX_UTTERANCE_MS = 5_000;

export interface UseVoiceCommandsOptions {
  /** The mic window: the caller computes `agent speaking || countdown`. */
  enabled: boolean;
  /**
   * The narrower classifier window: a countdown that is not overlapped by the
   * agent's own voice. While false the mic is held but no clip is recorded, so
   * agent speech cannot become a command.
   */
  commandsActive?: boolean;
  /** True while the push-to-talk button is recording; the listener yields. */
  suspended?: boolean;
  learnerId: string;
  sessionId: string | null;
  context: "session" | "summary" | "recap";
  /** Speech detected; pause the active auto-advance timer immediately. */
  onVoiceActive?: () => void;
  /**
   * The listener stopped or was suspended before delivering a command. The
   * caller must release the transient voice pause; only an explicit `wait`
   * result becomes the sticky brake.
   */
  onVoiceEnd?: () => void;
  onCommand: (command: VoiceCommand) => void;
}

export function useVoiceCommands(options: UseVoiceCommandsOptions): void {
  const {
    enabled,
    commandsActive = true,
    suspended = false,
    learnerId,
    sessionId,
    context,
  } = options;
  const commandsActiveRef = useRef(commandsActive);
  commandsActiveRef.current = commandsActive;
  const onVoiceActiveRef = useRef(options.onVoiceActive);
  onVoiceActiveRef.current = options.onVoiceActive;
  const onVoiceEndRef = useRef(options.onVoiceEnd);
  onVoiceEndRef.current = options.onVoiceEnd;
  const onCommandRef = useRef(options.onCommand);
  onCommandRef.current = options.onCommand;
  const cleanupRef = useRef<(() => void) | null>(null);

  const run = useCallback(
    async (isDisposed: () => boolean): Promise<void> => {
      if (!sessionId) return;
      let stream: MediaStream;
      try {
        stream = await acquireMicStream();
      } catch {
        return;
      }
      if (isDisposed()) {
        releaseMicStream();
        return;
      }

      let contextAudio: AudioContext;
      let analyser: AnalyserNode;
      try {
        contextAudio = new AudioContext();
        await contextAudio.resume().catch(() => {});
        const source = contextAudio.createMediaStreamSource(stream);
        analyser = contextAudio.createAnalyser();
        analyser.fftSize = 2048;
        source.connect(analyser);
      } catch {
        releaseMicStream();
        return;
      }
      if (isDisposed()) {
        void contextAudio.close().catch(() => {});
        releaseMicStream();
        return;
      }

      const bins = new Uint8Array(analyser.frequencyBinCount);
      const binHz = contextAudio.sampleRate / analyser.fftSize;
      const startBin = Math.max(0, Math.floor(SPEECH_BAND_HZ.low / binHz));
      const endBin = Math.min(bins.length - 1, Math.ceil(SPEECH_BAND_HZ.high / binHz));

      let cancelled = false;
      let recorder: MediaRecorder | null = null;
      let chunks: Blob[] = [];
      let recordingStartedAt = 0;
      let silenceMs = 0;
      let voiceMs = 0;

      const stopRecording = (): void => {
        if (!recorder) return;
        const current = recorder;
        recorder = null;
        if (current.state !== "inactive") current.stop();
      };

      const postClip = async (blob: Blob): Promise<void> => {
        try {
          const audio = await encodeForUpload(blob);
          if (cancelled) return;
          const response = await postVoiceCommand({
            learnerId,
            sessionId,
            context,
            audioBase64: audio.base64,
            mimeType: audio.mimeType,
          });
          if (!cancelled) onCommandRef.current(response.command);
        } catch {
          if (!cancelled) onCommandRef.current("none");
        }
      };

      const startRecording = (): void => {
        if (recorder) return;
        let current: MediaRecorder;
        try {
          current = new MediaRecorder(stream);
        } catch {
          return;
        }
        const mimeType = current.mimeType || "audio/webm";
        chunks = [];
        current.addEventListener("dataavailable", (event) => {
          if (event.data.size > 0) chunks.push(event.data);
        });
        current.addEventListener("stop", () => {
          const blob = new Blob(chunks, { type: mimeType });
          chunks = [];
          if (blob.size > 0) void postClip(blob);
          else if (!cancelled) onCommandRef.current("none");
        });
        try {
          current.start();
        } catch {
          return;
        }
        recorder = current;
        recordingStartedAt = performance.now();
        silenceMs = 0;
        voiceMs = 0;
        onVoiceActiveRef.current?.();
      };

      const timer = setInterval(() => {
        if (cancelled) return;
        const commandsActiveNow = commandsActiveRef.current;
        // Hold-only window (agent speech): keep the mic live, sample nothing.
        // A clip already in flight still finishes so a brake said just before
        // the countdown ended is not lost.
        if (!commandsActiveNow && !recorder) {
          voiceMs = 0;
          return;
        }

        analyser.getByteFrequencyData(bins);
        let sum = 0;
        for (let index = startBin; index <= endBin; index += 1) sum += bins[index] ?? 0;
        const bandAverage = sum / Math.max(1, endBin - startBin + 1);
        const now = performance.now();

        if (recorder) {
          if (bandAverage >= BAND_THRESHOLD) {
            silenceMs = 0;
          } else {
            silenceMs += SAMPLE_INTERVAL_MS;
          }
          if (silenceMs >= SILENCE_END_MS || now - recordingStartedAt >= MAX_UTTERANCE_MS) {
            stopRecording();
          }
          return;
        }

        if (!commandsActiveNow) return;

        if (bandAverage >= BAND_THRESHOLD) {
          voiceMs += SAMPLE_INTERVAL_MS;
          if (voiceMs >= VOICE_START_MS) startRecording();
        } else {
          voiceMs = 0;
        }
      }, SAMPLE_INTERVAL_MS);

      const cleanup = (): void => {
        cancelled = true;
        clearInterval(timer);
        stopRecording();
        void contextAudio.close().catch(() => {});
        releaseMicStream();
        // Suspension (system speech, push-to-talk) cancels an in-flight clip
        // without a command; release the transient pause it armed.
        onVoiceEndRef.current?.();
      };

      // The async `run` cannot return a cleanup directly; the ref bridges the
      // effect lifecycle to the WebAudio resources created inside it.
      if (isDisposed()) {
        cleanup();
        return;
      }
      cleanupRef.current = cleanup;
    },
    [context, learnerId, sessionId],
  );

  useEffect(() => {
    if (!enabled || suspended || !sessionId) return;
    let disposed = false;
    cleanupRef.current = null;
    void run(() => disposed);
    return () => {
      disposed = true;
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, [enabled, suspended, run, sessionId]);
}
