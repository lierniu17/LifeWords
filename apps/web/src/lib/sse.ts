// SSE helpers — dedupe and parsing kept pure so the reconnect rule (AC-23) can
// be enumerated without a browser.
//
// The server gives every event a per-session monotonic id. A reconnect can
// replay events that were already delivered (and a fresh EventSource after a
// refresh starts from zero), so the consumer must drop any id it has seen.

import type { AgentEvent } from "@app/shared";

export interface EventDeduper {
  /** True when this id was already delivered. Records unseen ids. */
  accept(id: string): boolean;
  /** Number of distinct ids seen; useful for assertions and diagnostics. */
  readonly size: number;
}

export function createEventDeduper(): EventDeduper {
  const seen = new Set<string>();
  return {
    accept(id: string): boolean {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    },
    get size(): number {
      return seen.size;
    },
  };
}

const EVENT_TYPES = new Set<AgentEvent["type"]>([
  "thinking",
  "tool_call",
  "tool_result",
  "content",
  "status",
  "done",
]);

function isEventType(value: unknown): value is AgentEvent["type"] {
  return typeof value === "string" && EVENT_TYPES.has(value as AgentEvent["type"]);
}

/**
 * Parse one SSE `data:` payload. Returns null for malformed frames rather than
 * throwing: a proxy that injects an error page must not take the session down.
 */
export function parseAgentEvent(data: string): AgentEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    return null;
  }

  if (typeof parsed !== "object" || parsed === null) return null;
  const record = parsed as Record<string, unknown>;
  if (typeof record.id !== "string" || !isEventType(record.type)) return null;

  return parsed as AgentEvent;
}
