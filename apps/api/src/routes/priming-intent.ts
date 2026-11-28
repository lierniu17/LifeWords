// Routes layer — the scene-priming familiarity probe.
//
// The session must already exist and be at `scene_priming`; that keeps the
// endpoint tied to a rate-limited session and makes it useless as a generic
// STT proxy. No evidence or summary is written.

import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import type { Db } from "../db/client.ts";
import {
  PrimingIntentInputSchema,
  PrimingIntentResponseSchema,
} from "../schemas/priming-intent.ts";
import { interpretPrimingIntent } from "../services/priming-intent-service.ts";
import type { VoiceAdapters } from "../voice/index.ts";

const json = "application/json";

const primingIntentRoute = createRoute({
  method: "post",
  path: "/priming-intent",
  tags: ["Sessions"],
  summary: "场景铺垫中的熟悉度探测",
  description:
    "只识别熟/不熟：词表匹配，听不清、不说话与 STT 不可用一律按不熟。不写 MasteryEvidence、不进会话摘要、不改变教学阶段。",
  request: {
    body: { content: { [json]: { schema: PrimingIntentInputSchema } } },
  },
  responses: {
    200: {
      content: { [json]: { schema: PrimingIntentResponseSchema } },
      description: "熟悉度结果（familiar=false 时客户端追加重申句）",
    },
    400: { description: "参数校验失败或当前不在场景铺垫阶段" },
    403: { description: "会话不属于该学习者" },
    404: { description: "会话不存在" },
  },
});

export function createPrimingIntentRoutes(db: Db, voice: VoiceAdapters): OpenAPIHono {
  return new OpenAPIHono().openapi(primingIntentRoute, async (c) => {
    const body = c.req.valid("json");
    const result = await interpretPrimingIntent(
      { db, voice },
      {
        learner_id: body.learner_id,
        session_id: body.session_id,
        audio_base64: body.audio_base64,
        mime_type: body.mime_type,
      },
    );

    if (!result.ok) {
      if (result.reason === "not_found") return c.json({ error: result.message }, 404);
      if (result.reason === "forbidden") return c.json({ error: result.message }, 403);
      return c.json({ error: result.message }, 400);
    }
    return c.json(result.value, 200);
  });
}
