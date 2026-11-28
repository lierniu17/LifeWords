// Routes layer — the voice-command listener behind the brake and the retained
// icon controls. The audio is transcribed and classified; nothing is stored.

import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import type { Db } from "../db/client.ts";
import { VoiceCommandInputSchema, VoiceCommandResponseSchema } from "../schemas/voice-command.ts";
import { interpretVoiceCommand } from "../services/voice-command-service.ts";
import type { VoiceAdapters } from "../voice/index.ts";

const json = "application/json";

const commandRoute = createRoute({
  method: "post",
  path: "/voice-command",
  tags: ["Sessions"],
  summary: "语音命令（等一下 / 累了 / 再听一遍）",
  description:
    "一次短音频，按共享词表判定 wait / fatigue / replay / none。自动推进计时期间说「等一下」即暂停；说「累了」「再听一遍」等价于点对应图标。不写证据、不推进阶段、不进摘要。",
  request: {
    body: { content: { [json]: { schema: VoiceCommandInputSchema } } },
  },
  responses: {
    200: {
      content: { [json]: { schema: VoiceCommandResponseSchema } },
      description: "命令（none 表示忽略）",
    },
    400: { description: "参数校验失败" },
    403: { description: "会话不属于该学习者" },
    404: { description: "会话不存在" },
  },
});

export function createVoiceCommandRoutes(db: Db, voice: VoiceAdapters): OpenAPIHono {
  return new OpenAPIHono().openapi(commandRoute, async (c) => {
    const body = c.req.valid("json");
    const result = await interpretVoiceCommand(
      { db, voice },
      {
        learner_id: body.learner_id,
        session_id: body.session_id,
        context: body.context,
        audio_base64: body.audio_base64,
        mime_type: body.mime_type,
      },
    );

    if (!result.ok) {
      if (result.reason === "not_found") return c.json({ error: result.message }, 404);
      return c.json({ error: result.message }, 403);
    }
    return c.json(result.value, 200);
  });
}
