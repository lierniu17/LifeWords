// Voice input seam.
//
// One microphone control, two implementations:
//
//   * dev/E2E (URL `?voiceStub=…`, never a production build): a fixed
//     transcript, so the real mic button can be driven without a provider;
//   * otherwise: capture and post the audio to the Bridge turn endpoint, which
//     transcribes it, records the judged attempt and advances the stored stage.
//
// The UI never gets a "skip voice" developer panel: both paths go through the
// same button and the same onResult callback.

import { useCallback, useEffect, useRef, useState } from "react";
import { postSceneIntent } from "../../../api/scene-intent.ts";
import { type SessionTurnResponse, useVoiceTurn, type VoiceResult } from "../../../api/sessions.ts";
import { type Recording, startRecording } from "../../../voice/capture.ts";
import type { DevVoiceScript } from "../../../voice/dev-stub.ts";

export type VoiceContext = "scene_select" | "repeat" | "verify" | "recap";

export interface UseVoiceInputOptions {
  learnerId: string;
  sessionId: string | null;
  context: VoiceContext;
  /** Returned by `?voiceStub=1`; e.g. the target word or "打电话". */
  fallbackTranscript: string;
  /** The rung active when the learner started speaking (evidence field). */
  fallbackLevel?: 0 | 1 | 2 | 3;
  /** Epoch ms when the question appeared, for response latency. */
  promptStartedAt?: number;
  onResult: (result: VoiceResult) => void;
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

  const deliver = useCallback(
    (result: VoiceResult) => {
      clearTimer();
      stubRef.current = null;
      if (!mountedRef.current) return;
      setListening(false);
      onResultRef.current(result);
    },
    [clearTimer],
  );

  const finishResponse = useCallback(
    (response: SessionTurnResponse) => {
      if (response.kind === "paused") {
        clearTimer();
        stubRef.current = null;
        if (!mountedRef.current) return;
        setListening(false);
        setError(response.message ?? "语音服务有点慢，进度还在。");
        return;
      }
      deliver({
        transcript: response.transcript ?? "",
        confidence: response.confidence ?? 0,
        wait: response.kind === "wait",
        // A repeat turn is never judged, so the server reports the STT outage
        // as `kind: "repeat"` with reason `stt_unavailable` rather than
        // `fallback`. Both mean "teaching continues on the cached line".
        degraded:
          response.kind === "fallback" ||
          response.reason === "stt_unavailable" ||
          response.reason === "low_confidence",
        spokenText: response.spoken_text,
        ttsSource: response.tts_source,
        message: response.message,
      });
    },
    [clearTimer, deliver],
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
    let audio;
    try {
      audio = await recording.stop();
    } catch {
      // A device that ends mid-recording must still release the button; the
      // learner can tap the candidates instead.
      fail();
      return;
    }

    // AC-2 / PRD F02: scene choice happens before a session exists, so it uses
    // the pre-session intent endpoint instead of the session-scoped turn.
    if (context === "scene_select") {
      try {
        const intent = await postSceneIntent({
          learnerId,
          audioBase64: audio.base64,
          mimeType: audio.mimeType,
        });
        deliver({
          transcript: intent.transcript,
          confidence: intent.confidence,
          sceneId: intent.scene_id,
          message: intent.message ?? undefined,
        });
      } catch {
        fail();
      }
      return;
    }

    if (!sessionId) {
      fail();
      return;
    }
    try {
      const result = await voiceTurn.mutateAsync({
        audio_base64: audio.base64,
        mime_type: audio.mimeType,
        context,
        response_latency_ms: options.promptStartedAt
          ? Math.max(0, Date.now() - options.promptStartedAt)
          : 0,
        fallback_level: options.fallbackLevel,
      });
      finishResponse(result);
    } catch {
      fail();
    }
  }, [
    context,
    deliver,
    fail,
    finishResponse,
    learnerId,
    options.fallbackLevel,
    options.promptStartedAt,
    voiceTurn,
  ]);

  const toggle = useCallback(async () => {
    if (listening) {
      const stub = stubRef.current;
      if (stub) {
        recordingRef.current?.cancel();
        recordingRef.current = null;
        deliver(stub);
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
        deliver(stub);
      }, DEV_STUB_LISTEN_MS);
      return;
    }

    // Scene selection is the one path that legitimately has no session yet; it
    // posts to /scene-intent instead of the turn endpoint.
    if (!sessionId && context !== "scene_select") {
      fail();
      return;
    }

    try {
      recordingRef.current = await startRecording();
    } catch {
      fail();
    }
  }, [context, deliver, fallbackTranscript, fail, listening, sessionId, stopRecording]);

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
