// Service layer — the MCP-style tool registry.
//
// Phase 1 registers exactly three tools (PRD 4.2). A name not in this table is
// rejected before any handler is looked up, which is the property AC-31's
// trajectory assertion depends on. Input is parsed before the handler runs and
// output is parsed after it returns; a handler cannot widen the contract
// accidentally.

import type { z } from "zod";
import {
  AdvanceStageInputSchema,
  AdvanceStageOutputSchema,
  RecordMasteryEvidenceInputSchema,
  RecordMasteryEvidenceOutputSchema,
  SearchSceneAssetsInputSchema,
  SearchSceneAssetsOutputSchema,
} from "../../schemas/tools.ts";
import { recordToolCallFailure } from "../telemetry-service.ts";
import { advanceStage } from "./advance-stage.ts";
import { recordMasteryEvidence } from "./record-evidence.ts";
import { searchSceneAssets } from "./search-assets.ts";
import type { ToolContext, ToolError, ToolResult } from "./types.ts";

interface ToolDefinition {
  input: z.ZodType;
  output: z.ZodType;
  run: (input: never, ctx: ToolContext) => Promise<ToolResult<unknown>>;
}

const TOOLS: Record<string, ToolDefinition> = {
  search_scene_assets: {
    input: SearchSceneAssetsInputSchema,
    output: SearchSceneAssetsOutputSchema,
    run: searchSceneAssets as ToolDefinition["run"],
  },
  record_mastery_evidence: {
    input: RecordMasteryEvidenceInputSchema,
    output: RecordMasteryEvidenceOutputSchema,
    run: recordMasteryEvidence as ToolDefinition["run"],
  },
  advance_stage: {
    input: AdvanceStageInputSchema,
    output: AdvanceStageOutputSchema,
    run: advanceStage as ToolDefinition["run"],
  },
};

export const REGISTERED_TOOL_NAMES = Object.freeze(Object.keys(TOOLS));

export interface CallToolSuccess {
  ok: true;
  name: string;
  /** Output already validated against the tool's output schema. */
  value: unknown;
}

export interface CallToolFailure {
  ok: false;
  name: string;
  error: ToolError;
}

export type CallToolResult = CallToolSuccess | CallToolFailure;

function invalidInput(error: z.ZodError): ToolError {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    fields[key] ??= issue.message;
  }
  return { code: "invalid_input", message: "工具参数校验失败", fields };
}

export async function callTool(
  name: string,
  rawInput: unknown,
  ctx: ToolContext,
): Promise<CallToolResult> {
  const definition = Object.hasOwn(TOOLS, name) ? TOOLS[name] : undefined;
  if (!definition) {
    const error: ToolError = {
      code: "unregistered_tool",
      message: `未注册的工具：${name}`,
    };
    await recordToolCallFailure(ctx.db, { tool: name, code: error.code, message: error.message });
    return { ok: false, name, error };
  }

  const parsedInput = definition.input.safeParse(rawInput);
  if (!parsedInput.success) {
    const error = invalidInput(parsedInput.error);
    await recordToolCallFailure(ctx.db, { tool: name, code: error.code, message: error.message });
    return { ok: false, name, error };
  }

  let result: ToolResult<unknown>;
  try {
    result = await definition.run(parsedInput.data as never, ctx);
  } catch (err) {
    const error: ToolError = {
      code: "internal_error",
      message: err instanceof Error ? err.message : String(err),
    };
    await recordToolCallFailure(ctx.db, { tool: name, code: error.code, message: error.message });
    return { ok: false, name, error };
  }

  if (!result.ok) {
    await recordToolCallFailure(ctx.db, {
      tool: name,
      code: result.error.code,
      message: result.error.message,
    });
    return { ok: false, name, error: result.error };
  }

  const parsedOutput = definition.output.safeParse(result.value);
  if (!parsedOutput.success) {
    const error: ToolError = {
      code: "invalid_output",
      message: `工具输出不符合契约：${name}`,
    };
    await recordToolCallFailure(ctx.db, { tool: name, code: error.code, message: error.message });
    return { ok: false, name, error };
  }

  return { ok: true, name, value: parsedOutput.data };
}
