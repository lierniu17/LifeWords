// Event-stream module — the only subscriber to the SSE endpoint, and the
// session's server-progress reader.
//
// The server's `scene_progress` is the authoritative resume point (AC-24). The
// query is read alongside the stream so a refreshed page can reconcile against
// it; the local mirror in session-progress.ts remains the offline fallback.

import type { AgentEvent } from "@app/shared";
import { useEffect, useRef, useState } from "react";
import {
  type ConnectionState,
  type SessionProgressResponse,
  useSessionEvents,
  useSessionProgress,
} from "../../../api/sessions.ts";
import { EventStream } from "./EventStream.tsx";

export interface EventStreamModuleProps {
  learnerId: string;
  sessionId: string | null;
  onEvent: (event: AgentEvent) => void;
  onProgress?: (progress: SessionProgressResponse) => void;
}

export function EventStreamModule({
  learnerId,
  sessionId,
  onEvent,
  onProgress,
}: EventStreamModuleProps) {
  const [connection, setConnection] = useState<ConnectionState>("online");
  const progress = useSessionProgress(learnerId, sessionId);

  const onProgressRef = useRef(onProgress);
  onProgressRef.current = onProgress;

  useSessionEvents(learnerId, sessionId, {
    onEvent,
    onConnection: setConnection,
  });

  useEffect(() => {
    if (progress.data) onProgressRef.current?.(progress.data);
  }, [progress.data]);

  return <EventStream connection={connection} />;
}
