// Session data source — the only place the session page reaches the Bridge.
//
// Cache keys include BOTH the learner id and the session id. A key that omitted
// the learner would leak one device's session into another after an identity
// change; a key that omitted the session would serve a finished session's cache
// to a freshly created one. Neither failure shows up as an error — only as a
// screen that silently does not refresh.

import type { AgentEvent, SessionSummary, TeachingStage } from "@app/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { api } from "./client.ts";

export interface SessionProgress {
  group_index: number;
  word_index: number;
  stage: TeachingStage;
  current_word: string;
}

export interface CreateSessionResponse {
  session_id: string;
  learner_id: string;
  scene_id: string;
  status: "active" | "completed" | "ended_early" | "time_limit";
  last_event_id: number;
  /** AC-24: the stored group boundary for a returning learner. */
  progress: SessionProgress;
}

export interface EndSessionInput {
  reason: "completed" | "ended_early" | "time_limit";
  silence_timeouts?: number;
  explicit_fatigue?: boolean;
}

export type SessionTurnInput =
  | { mode: "start"; group_index?: number; word_index?: number }
  | { mode: "repeat_end"; learner_confirmed?: boolean }
  | {
      mode: "tap";
      context: "verify";
      selected_word: string;
      response_latency_ms: number;
      fallback_level: 0 | 1 | 2 | 3;
    }
  | {
      mode: "voice";
      context: "repeat" | "verify" | "recap";
      audio_base64: string;
      mime_type: string;
      response_latency_ms?: number;
      fallback_level?: 0 | 1 | 2 | 3;
    };

export interface SessionTurnResponse {
  kind: "state" | "judged" | "repeat" | "recap" | "confirm" | "fallback" | "paused" | "wait";
  transcript?: string;
  confidence?: number;
  band?: "high" | "medium" | "low";
  /** AC-25: `cache` means live TTS failed and a pre-synthesised line was used. */
  spoken_text?: string;
  tts_source?: "live" | "cache";
  stt_attempts?: number;
  correct?: boolean;
  evidence_recorded: boolean;
  fallback_level?: 0 | 1 | 2 | 3;
  stage: TeachingStage;
  group_index: number;
  word_index: number;
  current_word: string;
  lit_words: string[];
  struggling_words: string[];
  word_complete: boolean;
  group_complete: boolean;
  scene_complete: boolean;
  struggling_word: string | null;
  reason?: string;
  message?: string;
}

export interface SessionProgressResponse {
  session_id: string;
  learner_id: string;
  scene_id: string;
  progress: SessionProgress;
  lit_words: string[];
  struggling_words: string[];
}

/** The spoken turn: one recorded turn through the same endpoint as taps. */
export interface VoiceTurnRequest {
  context: "repeat" | "verify" | "recap";
  audio_base64: string;
  mime_type: string;
  response_latency_ms?: number;
  fallback_level?: 0 | 1 | 2 | 3;
  consecutive_misses?: number;
}

export interface VoiceResult {
  transcript: string;
  confidence: number;
  /** AC-2: the scene the pre-session intent endpoint matched, if any. */
  sceneId?: string | null;
  /** AC-18: the learner said "hold on" — keep the floor, do not judge. */
  wait?: boolean;
  /** AC-25: the server used cached audio because live TTS failed. */
  spokenText?: string;
  ttsSource?: "live" | "cache";
  /** The spoken turn could not be transcribed; teaching continues. */
  degraded?: boolean;
  message?: string;
}

export const sessionKeys = {
  all: (learnerId: string) => ["sessions", learnerId] as const,
  detail: (learnerId: string, sessionId: string) => ["sessions", learnerId, sessionId] as const,
  events: (learnerId: string, sessionId: string) =>
    ["sessions", learnerId, sessionId, "events"] as const,
  progress: (learnerId: string, sessionId: string) =>
    ["sessions", learnerId, sessionId, "progress"] as const,
  voiceTurn: (learnerId: string, sessionId: string) =>
    ["sessions", learnerId, sessionId, "voice-turn"] as const,
};

export function useCreateSession(learnerId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (sceneId: string) =>
      api.post<CreateSessionResponse>("/sessions", {
        learner_id: learnerId,
        scene_id: sceneId,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: sessionKeys.all(learnerId) });
    },
  });
}

export function useEndSession(learnerId: string, sessionId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: EndSessionInput) => {
      if (!sessionId) throw new Error("还没有会话");
      return api.post<SessionSummary>(`/sessions/${sessionId}/end`, input);
    },
    onSuccess: () => {
      if (sessionId) {
        void queryClient.invalidateQueries({
          queryKey: sessionKeys.detail(learnerId, sessionId),
        });
      }
    },
  });
}

/**
 * Post one turn — tapped or spoken — to the Bridge.
 *
 * The server records evidence and advances the stored position on the same
 * request, so the client's optimistic UI and the append-only log stay in step.
 */
export function useSubmitTurn(learnerId: string, sessionId: string | null) {
  return useMutation({
    mutationFn: async (input: SessionTurnInput) => {
      if (!sessionId) throw new Error("还没有会话");
      return api.post<SessionTurnResponse>(`/sessions/${sessionId}/turn`, {
        learner_id: learnerId,
        ...input,
      });
    },
  });
}

/** Voice is the same turn endpoint with `mode: "voice"`. */
export function useVoiceTurn(learnerId: string, sessionId: string | null) {
  const submit = useSubmitTurn(learnerId, sessionId);

  return {
    ...submit,
    mutateAsync: (request: VoiceTurnRequest) =>
      submit.mutateAsync({ mode: "voice", ...request } as SessionTurnInput),
  };
}

/** AC-24: the server's stored resume point, used on refresh/re-entry. */
export function useSessionProgress(learnerId: string, sessionId: string | null) {
  return useQuery({
    queryKey: sessionId
      ? sessionKeys.progress(learnerId, sessionId)
      : [...sessionKeys.all(learnerId), "progress", "none"],
    queryFn: () => {
      if (!sessionId) throw new Error("还没有会话");
      return api.get<SessionProgressResponse>(`/sessions/${sessionId}/progress`);
    },
    enabled: sessionId !== null,
    staleTime: 0,
  });
}

export type ConnectionState = "online" | "reconnecting";

const EVENT_TYPES: AgentEvent["type"][] = [
  "thinking",
  "tool_call",
  "tool_result",
  "content",
  "status",
  "done",
];

export interface SessionEventHandlers {
  onEvent: (event: AgentEvent) => void;
  onConnection: (state: ConnectionState) => void;
}

/**
 * Consume the session SSE stream.
 *
 * Native EventSource already sends `Last-Event-ID` on its own reconnect, and the
 * Bridge replies with `retry: 1000`, so recovery happens within the two-second
 * budget (AC-23). What EventSource does NOT do is dedupe: a reconnect — or a
 * fresh mount after refresh, which starts at id 0 — replays frames the UI has
 * already played. The Set below is that dedupe.
 */
export function useSessionEvents(
  learnerId: string,
  sessionId: string | null,
  handlers: SessionEventHandlers,
): void {
  const onEvent = useRef(handlers.onEvent);
  const onConnection = useRef(handlers.onConnection);
  onEvent.current = handlers.onEvent;
  onConnection.current = handlers.onConnection;

  useEffect(() => {
    if (!sessionId) return;
    // A future auth header will derive from the learner; keeping it in the
    // effect's closure also makes the identity explicit at the reconnect point.
    void learnerId;

    const seen = new Set<string>();
    let closed = false;
    const source = new EventSource(`/api/sessions/${sessionId}/events`);

    const deliver = (raw: string): void => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return;
      }
      if (typeof parsed !== "object" || parsed === null) return;
      const record = parsed as { id?: unknown; type?: unknown };
      if (typeof record.id !== "string" || typeof record.type !== "string") return;

      if (seen.has(record.id)) return;
      seen.add(record.id);
      onEvent.current(parsed as AgentEvent);

      // The stream is over after `done`. Closing here prevents EventSource from
      // reconnecting (and flashing the offline banner) on a connection the
      // server has already finished.
      if (record.type === "done") {
        closed = true;
        source.close();
      }
    };

    const listeners: { type: string; handler: (event: Event) => void }[] = [];
    for (const type of EVENT_TYPES) {
      const handler = (event: Event): void => {
        const message = event as MessageEvent<string>;
        deliver(message.data);
      };
      source.addEventListener(type, handler);
      listeners.push({ type, handler });
    }

    // Frames without an `event:` field dispatch through onmessage. The Bridge
    // always sets one, but a proxy that normalises the stream may not.
    const messageHandler = (event: MessageEvent<string>): void => deliver(event.data);
    source.addEventListener("message", messageHandler);
    source.addEventListener("open", () => onConnection.current("online"));

    const errorHandler = (): void => {
      if (closed) return;
      onConnection.current("reconnecting");
      // EventSource reconnects by itself using the server's retry hint. A CLOSED
      // source would not, but that only happens when we closed it deliberately.
    };
    source.addEventListener("error", errorHandler);

    // The browser's own offline event fires before the stream necessarily
    // errors, so the learner sees the strip immediately. It never claims
    // recovery until the stream is actually OPEN again.
    const offlineHandler = (): void => onConnection.current("reconnecting");
    const onlineHandler = (): void => {
      if (source.readyState === EventSource.OPEN) onConnection.current("online");
    };
    window.addEventListener("offline", offlineHandler);
    window.addEventListener("online", onlineHandler);

    return () => {
      closed = true;
      window.removeEventListener("offline", offlineHandler);
      window.removeEventListener("online", onlineHandler);
      for (const entry of listeners) source.removeEventListener(entry.type, entry.handler);
      source.removeEventListener("message", messageHandler);
      source.removeEventListener("error", errorHandler);
      source.close();
    };
    // learnerId participates in the cache identity even though EventSource has
    // no headers; a future auth header will come from here.
  }, [learnerId, sessionId]);
}
