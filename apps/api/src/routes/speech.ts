// Routes layer — scripted-line speech. Returns raw audio bytes; 204 means "no
// provider voice here, speak it yourself", which is what stub mode answers.

import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import type { Db } from "../db/client.ts";
import { SpeechInputSchema } from "../schemas/speech.ts";
import { synthesizeLine } from "../services/speech-service.ts";
import type { VoiceAdapters } from "../voice/index.ts";

const json = "application/json";

const speechRoute = createRoute({
  method: "post",
  path: "/speech",
  tags: ["Sessions"],
  summary: "合成一句台词的语音",
  description:
    "用 Bridge 的 TTS 合成一句脚本台词，直接返回音频字节，保证整场会话同一音色。stub 模式返回 204，前端改用浏览器自带朗读。不写数据库。",
  request: {
    body: { content: { [json]: { schema: SpeechInputSchema } } },
  },
  responses: {
    200: {
      content: {
        "audio/mpeg": { schema: { type: "string", format: "binary" } },
        "audio/wav": { schema: { type: "string", format: "binary" } },
      },
      description: "音频字节",
    },
    204: { description: "没有可播放的合成语音（stub 模式），由前端自行朗读" },
    400: { description: "参数校验失败" },
    403: { description: "会话不属于该学习者" },
    404: { description: "会话不存在" },
    503: { description: "语音合成暂时不可用" },
  },
});

export function createSpeechRoutes(db: Db, voice: VoiceAdapters): OpenAPIHono {
  return new OpenAPIHono().openapi(speechRoute, async (c) => {
    const result = await synthesizeLine({ db, voice }, c.req.valid("json"));

    if (result.ok) {
      // Copy into a plain ArrayBuffer-backed view: the adapter may hand back a
      // view over a shared or pooled buffer, which Response cannot take.
      return c.body(Uint8Array.from(result.value.data), 200, {
        "content-type": result.value.mimeType,
      });
    }
    switch (result.reason) {
      case "stubbed":
        return c.body(null, 204);
      case "unavailable":
        return c.json({ error: result.message }, 503);
      case "not_found":
        return c.json({ error: result.message }, 404);
      case "forbidden":
        return c.json({ error: result.message }, 403);
    }
  });
}
