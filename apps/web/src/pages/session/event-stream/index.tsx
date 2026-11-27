// Event-stream module — the only subscriber to the SSE endpoint.

import type { AgentEvent } from "@app/shared";
import { useState } from "react";
import { type ConnectionState, useSessionEvents } from "../../../api/sessions.ts";
import { EventStream } from "./EventStream.tsx";

export interface EventStreamModuleProps {
  learnerId: string;
  sessionId: string | null;
  onEvent: (event: AgentEvent) => void;
}

export function EventStreamModule({ learnerId, sessionId, onEvent }: EventStreamModuleProps) {
  const [connection, setConnection] = useState<ConnectionState>("online");

  useSessionEvents(learnerId, sessionId, {
    onEvent,
    onConnection: setConnection,
  });

  return <EventStream connection={connection} />;
}
