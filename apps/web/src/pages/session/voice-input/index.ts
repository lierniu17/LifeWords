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
import { ApiRequestError } from "../../../api/client.ts";
import { postSceneIntent } from "../../../api/scene-intent.ts";
import { type SessionTurnResponse, useVoiceTurn, type VoiceResult } from "../../../api/sessions.ts";
import {
  type RecordedAudio,
  type Recording,
  startRecording,
  VoiceCaptureError,
} from "../../../voice/capture.ts";
import type { DevVoiceScript } from "../../../voice/dev-stub.ts";
import { MIC_UNAVAILABLE_MESSAGE } from "../../../voice/mic-permission.ts";

export type VoiceContext = "scene_select" | "repeat" | "verify" | "recap";

export interface UseVoiceInputOptions {
  learnerId: string;
  sessionId: string | null;
  context: VoiceContext;
  /** Returned by `?voiceStub=1`; e.g. the target word or "打电话". */
  fallbackTranscript: string;
  /** The rung active when the learner started speaking (evidence field). */
  fallbackLevel?: 0 | 1 | 2 | 3;
  /** Misses in a row on this prompt (AC-17). */
  consecutiveMisses?: number;
  /** Epoch ms when the question appeared, for response latency. */
  promptStartedAt?: number;
  onResult: (result: VoiceResult) => void;
  /**
   * Capture failed (permission denied, no device, recorder inactive). The
   * repeat stage uses this to skip to text_priority instead of blocking the
   * learner; other stages keep their tap/exit paths.
   */
  onMicUnavailable?: () => void;
}

export interface VoiceInput {
  listening: boolean;
  error: string | null;
  toggle: () => void;
  clearError: () => void;
}

const VOICE_UNAVAILABLE = "语音暂时用不了，用手点也行。";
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
  const onMicUnavailableRef = useRef(options.onMicUnavailable);
  onMicUnavailableRef.current = options.onMicUnavailable;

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
          response.reason === "not_understood",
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

  /**
   * A capture failure is different from a failed turn: the learner never got
   * to speak. Say what still works and let the stage decide whether to skip.
   */
  const micUnavailable = useCallback(() => {
    clearTimer();
    stubRef.current = null;
    if (!mountedRef.current) return;
    setListening(false);
    setError(MIC_UNAVAILABLE_MESSAGE);
    onMicUnavailableRef.current?.();
  }, [clearTimer]);

  /** An empty clip is a "no sound" miss, not a missing microphone. */
  const captureFailed = useCallback(
    (error: unknown) => {
      if (error instanceof VoiceCaptureError && error.code === "empty") {
        fail();
        return;
      }
      micUnavailable();
    },
    [fail, micUnavailable],
  );

  const stopRecording = useCallback(async (): Promise<void> => {
    const recording = recordingRef.current;
    recordingRef.current = null;
    if (!recording) {
      micUnavailable();
      return;
    }
    let audio: RecordedAudio;
    try {
      audio = await recording.stop();
    } catch (error) {
      // A device that ends mid-recording must still release the button; the
      // learner can tap the candidates instead.
      captureFailed(error);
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
          confidence: intent.confidence ?? 0,
          sceneId: intent.scene_id,
          message: intent.message ?? undefined,
        });
      } catch (error) {
        // A 429 carries the spoken limit sentence; a network failure does not.
        if (error instanceof ApiRequestError) {
          clearTimer();
          stubRef.current = null;
          if (!mountedRef.current) return;
          setListening(false);
          setError(error.message);
        } else {
          fail();
        }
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
        consecutive_misses: options.consecutiveMisses,
      });
      finishResponse(result);
    } catch {
      fail();
    }
  }, [
    captureFailed,
    clearTimer,
    context,
    deliver,
    fail,
    finishResponse,
    learnerId,
    micUnavailable,
    options.consecutiveMisses,
    options.fallbackLevel,
    options.promptStartedAt,
    sessionId,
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
    } catch (error) {
      captureFailed(error);
    }
  }, [
    captureFailed,
    context,
    deliver,
    fail,
    fallbackTranscript,
    listening,
    sessionId,
    stopRecording,
  ]);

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
