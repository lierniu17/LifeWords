// Tool 1 — search_scene_assets (PRD 4.2).
//
// Structured field filtering, NOT vector retrieval. The catalog is static in
// phase 1; this handler only validates scene membership and delegates.

import type { z } from "zod";
import type { SearchSceneAssetsInputSchema } from "../../schemas/tools.ts";
import { isKnownScene, searchAssets } from "../asset-catalog.ts";
import type { ToolContext, ToolResult } from "./types.ts";

type Input = z.infer<typeof SearchSceneAssetsInputSchema>;
type Output = { assets: ReturnType<typeof searchAssets> };

export async function searchSceneAssets(
  input: Input,
  _ctx: ToolContext,
): Promise<ToolResult<Output>> {
  if (!isKnownScene(input.scene_id)) {
    return {
      ok: false,
      error: {
        code: "unknown_scene",
        message: `未知场景：${input.scene_id}`,
      },
    };
  }

  return {
    ok: true,
    value: {
      assets: searchAssets({
        sceneId: input.scene_id,
        stage: input.stage,
        targetWord: input.target_word,
      }),
    },
  };
}
