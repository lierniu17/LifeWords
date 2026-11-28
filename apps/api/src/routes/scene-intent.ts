// Routes layer — the one endpoint that runs before a session exists.
//
// PRD F02 is P0: a learner who cannot read must be able to choose the scene by
// speaking. The browser records one clip and posts it here; the Bridge uses the
// same STT adapter as the turn pipeline, matches the shared vocabulary, and
// returns a spoken-friendly miss message. No session id, no evidence, no audio
// storage.

import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import type { Db } from "../db/client.ts";
import { SceneIntentInputSchema, SceneIntentResponseSchema } from "../schemas/scene-intent.ts";
import { RateLimitedResponseSchema } from "../schemas/sessions.ts";
import { checkSceneIntentLimit } from "../services/rate-limit-service.ts";
import { interpretSceneIntent } from "../services/scene-intent-service.ts";
import type { VoiceAdapters } from "../voice/index.ts";
import { clientIp } from "./client-ip.ts";

const json = "application/json";

const intentRoute = createRoute({
  method: "post",
  path: "/scene-intent",
  tags: ["Sessions"],
  summary: "会话建立前的语音选场景",
  description:
    "复用 STT 适配层：静默重试一次，按共享词表匹配场景；匹配不上或语音不可用时返回可直接朗读的友好文案。按 IP 计入 AC-28 的日限额，超限同样返回可朗读句子。不建立会话、不写证据、不保存音频。",
  request: {
    body: { content: { [json]: { schema: SceneIntentInputSchema } } },
  },
  responses: {
    200: {
      content: { [json]: { schema: SceneIntentResponseSchema } },
      description: "匹配结果（matched=false 时 message 可直接朗读）",
    },
    400: { description: "参数校验失败" },
    429: {
      content: { [json]: { schema: RateLimitedResponseSchema } },
      description: "该 IP 今日语音尝试已达上限（voice_text 可直接朗读）",
    },
  },
});

export function createSceneIntentRoutes(db: Db, voice: VoiceAdapters): OpenAPIHono {
  return new OpenAPIHono().openapi(intentRoute, async (c) => {
    const limit = await checkSceneIntentLimit(db, { ip: clientIp(c) });
    if (!limit.allowed) {
      return c.json(
        {
          error: limit.message,
          dimension: limit.dimension,
          voice_text: limit.message,
        },
        429,
      );
    }

    const body = c.req.valid("json");
    const result = await interpretSceneIntent(voice, {
      audioBase64: body.audio_base64,
      mimeType: body.mime_type,
    });

    return c.json(
      {
        matched: result.matched,
        scene_id: result.sceneId,
        transcript: result.transcript,
        confidence: result.confidence,
        message: result.message,
      },
      200,
    );
  });
}
