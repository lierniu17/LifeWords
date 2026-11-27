// Test-support routes. NOT mounted in production.
//
// The E2E layer needs each spec to start from a known-empty database. Rather
// than let tests reach into PostgreSQL directly (which would couple them to the
// table structure and bypass the layering), the reset is a route: it goes
// through the same stack as everything else, and it is only reachable when the
// app is constructed with e2eSupport: true.
//
// BOT cases also need to steer the scripted voice adapters (a low-confidence
// answer, an STT outage, a TTS outage). That steering is server-side on purpose:
// the browser still clicks the same microphone button and posts the same turn
// request as production, so the test never takes a browser-only shortcut.
// `POST /api/test/voice` only touches adapters that are actually the stubs; a
// real-adapter stack answers 409 instead of quietly pretending to change it.

import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { Db } from "../db/client.ts";
import { truncateAll } from "../repositories/test-support-repository.ts";
import type { VoiceAdapters } from "../voice/index.ts";
import { PlaceholderTtsAdapter, ScriptedSttAdapter } from "../voice/stubs.ts";

const resetRoute = createRoute({
  method: "post",
  path: "/test/reset",
  tags: ["Test support"],
  summary: "清空所有表（仅测试环境）",
  description: "只在 E2E_SUPPORT=1 时可达；其他环境返回 404。",
  responses: {
    204: { description: "已清空" },
  },
});

const FailureModeSchema = z.enum(["none", "once", "always"]);

const VoiceConfigSchema = z
  .object({
    stt: z
      .object({
        transcript: z.string().optional(),
        confidence: z.number().min(0).max(1).optional(),
        failure: FailureModeSchema.optional(),
      })
      .optional(),
    tts: z
      .object({
        failure: FailureModeSchema.optional(),
      })
      .optional(),
    /** Restore both adapters to their constructor defaults. */
    reset: z.boolean().optional(),
  })
  .openapi("TestVoiceConfig");

const voiceConfigRoute = createRoute({
  method: "post",
  path: "/test/voice",
  tags: ["Test support"],
  summary: "配置脚本化语音桩（仅测试环境）",
  description:
    "只修改 ScriptedSttAdapter / PlaceholderTtsAdapter。真实适配器栈返回 409，避免测试以为改了而实际没改。",
  request: {
    body: { content: { "application/json": { schema: VoiceConfigSchema } } },
  },
  responses: {
    200: { description: "已配置" },
    409: { description: "当前栈不是脚本化语音桩" },
  },
});

export function createTestSupportRoutes(db: Db, voice?: VoiceAdapters): OpenAPIHono {
  const routes = new OpenAPIHono();

  routes.openapi(resetRoute, async (c) => {
    await truncateAll(db);
    return c.body(null, 204);
  });

  routes.openapi(voiceConfigRoute, async (c) => {
    const stt = voice?.stt;
    const tts = voice?.tts;
    if (!(stt instanceof ScriptedSttAdapter) || !(tts instanceof PlaceholderTtsAdapter)) {
      return c.json({ error: "当前语音适配器不是脚本化桩" }, 409);
    }

    const body = c.req.valid("json");
    if (body.reset) {
      stt.setResult({ transcript: "接", confidence: 0.95 });
      stt.configureFailure("none");
      tts.configureFailure("none");
      return c.json({ configured: true }, 200);
    }

    if (body.stt) {
      const { failure, ...result } = body.stt;
      stt.setResult(result);
      if (failure) stt.configureFailure(failure);
    }
    if (body.tts?.failure) tts.configureFailure(body.tts.failure);

    return c.json({ configured: true }, 200);
  });

  return routes;
}
