// Service layer — tool-layer vocabulary.
//
// Tools return a result union rather than throwing for expected outcomes
// ("not verified", "unknown scene"), matching the project's ServiceResult
// convention. The route layer never sees these; only the agent loop and the
// evaluation runner do.

import type { Db } from "../../db/client.ts";

export type ToolErrorCode =
  | "unregistered_tool"
  | "invalid_input"
  | "invalid_output"
  | "unknown_scene"
  | "unknown_word"
  | "session_not_found"
  | "learner_session_mismatch"
  | "progress_missing"
  | "repeat_turn_not_finished"
  | "verification_not_passed"
  | "illegal_transition"
  | "internal_error";

export interface ToolError {
  code: ToolErrorCode;
  message: string;
  /** Field-level detail for invalid input, mirroring the HTTP 400 shape. */
  fields?: Record<string, string>;
}

export type ToolResult<T> = { ok: true; value: T } | { ok: false; error: ToolError };

export interface ToolContext {
  db: Db;
  /** Injectable clock so tests can pin timestamps. */
  now?: () => Date;
}

export interface ToolOutcome {
  name: string;
  ok: boolean;
  value?: unknown;
  error?: ToolError;
}

/** One executed tool call, as the evaluation trace records it. */
export interface ToolCallTrace {
  name: string;
  arguments: unknown;
  ok: boolean;
  error?: ToolError;
}
