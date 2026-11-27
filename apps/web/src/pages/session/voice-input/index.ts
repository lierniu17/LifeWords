// Voice input seam.
//
// One microphone control, two implementations:
//
//   * dev/E2E (URL `?voiceStub=…`, never in a production build): a fixed
//     transcript, so BOT cases can drive the *real* mic button end to end while
//     the provider and the Bridge turn endpoint are still undecided;
//   * otherwise: capture the microphone and post the audio. The Bridge's
//     service layer exists, but its HTTP route does not yet — a 404 surfaces as
//     a recoverable "use the options instead" message, never a white screen.
//
// The UI never gets a "skip voice" developer panel: both paths go through the
// same button and the same onResult callback.

import { useCallback, useEffect, useRef, useState } from "react";
import { useVoiceTurn, type VoiceTurnResponse } from "../../../api/sessions.ts";
import { type Recording, startRecording } from "../../../voice/capture.ts";
import type { DevVoiceScript } from "../../../voice/dev-stub.ts";

export type VoiceContext = "scene_select" | "repeat" | "verify" | "recap";

export interface UseVoiceInputOptions {
  learnerId: string;
  sessionId: string | null;
  context: VoiceContext;
  /** Returned by `?voiceStub=1`; e.g. the target word or "打电话". */
  fallbackTranscript: string;
  onResult: (result: VoiceTurnResponse) => void;
}

export interface VoiceInput {
  listening: boolean;
  error: string | null;
  toggle: () => void;
  clearError: () => void;
}

const VOICE_UNAVAILABLE = "语音暂时用不了，先点字选。";
const DEV_STUB_LISTEN_MS = 700;

async function loadDevScript(fallbackTranscript: string): Promise<DevVoiceScript | null> {
  // `import.meta.env.DEV` is replaced with a literal at build time; the dynamic
  // import is unreachable in production.
  if (!import.meta.env.DEV) return null;
  if (typeof window === "undefined") return null;
  if (!new URLSearchParams(window.location.search).has("voiceStub")) return null;

  const module = await import("../../../voice/dev-stub.ts");
  return module.readDevVoiceScript(window.location.search, fallbackTranscript);
}

export function useVoiceInput(options: UseVoiceInputOptions): VoiceInput {
  const { learnerId, sessionId, context, fallbackTranscript } = options;
  const voiceTurn = useVoiceTurn(learnerId, sessionId);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recordingRef = useRef<Recording | null>(null);
  const stubRef = useRef<DevVoiceScript | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  const onResultRef = useRef(options.onResult);
  onResultRef.current = options.onResult;

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const finish = useCallback(
    (result: VoiceTurnResponse) => {
      clearTimer();
      stubRef.current = null;
      if (!mountedRef.current) return;
      setListening(false);
      onResultRef.current(result);
    },
    [clearTimer],
  );

  const fail = useCallback(() => {
    clearTimer();
    stubRef.current = null;
    if (!mountedRef.current) return;
    setListening(false);
    setError(VOICE_UNAVAILABLE);
  }, [clearTimer]);

  const stopRecording = useCallback(async (): Promise<void> => {
    const recording = recordingRef.current;
    recordingRef.current = null;
    if (!recording) {
      fail();
      return;
    }
    try {
      const audio = await recording.stop();
      const result = await voiceTurn.mutateAsync({
        audio_base64: audio.base64,
        mime_type: audio.mimeType,
        context,
        target: context === "verify" ? fallbackTranscript : undefined,
      });
      finish(result);
    } catch {
      fail();
    }
  }, [context, fail, fallbackTranscript, finish, voiceTurn]);

  const toggle = useCallback(async () => {
    if (listening) {
      const stub = stubRef.current;
      if (stub) {
        recordingRef.current?.cancel();
        recordingRef.current = null;
        finish(stub);
        return;
      }
      await stopRecording();
      return;
    }

    setError(null);
    setListening(true);

    const stub = await loadDevScript(fallbackTranscript);
    if (stub) {
      stubRef.current = stub;
      // Capture when a device exists so the button is genuinely exercised; a
      // headless run without a microphone still proceeds to the fixed script.
      try {
        recordingRef.current = await startRecording();
      } catch {
        recordingRef.current = null;
      }
      timerRef.current = setTimeout(() => {
        recordingRef.current?.cancel();
        recordingRef.current = null;
        finish(stub);
      }, DEV_STUB_LISTEN_MS);
      return;
    }

    if (!sessionId) {
      fail();
      return;
    }

    try {
      recordingRef.current = await startRecording();
    } catch {
      fail();
    }
  }, [fallbackTranscript, fail, finish, listening, sessionId, stopRecording]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimer();
      recordingRef.current?.cancel();
      recordingRef.current = null;
    };
  }, [clearTimer]);

  return {
    listening,
    error,
    toggle: () => {
      void toggle();
    },
    clearError: () => setError(null),
  };
}
