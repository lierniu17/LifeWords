// App assembly only — no listening, no environment reading.
//
// Keeping construction separate from `index.ts` is what lets tests inject a
// throwaway PostgreSQL database and a fixed version without touching process
// env. Layering (see .agents/skills/project-guide/backend-architecture.md):
//   routes/        HTTP + OpenAPI declarations
//   services/      business rules, no HTTP types
//   repositories/  the only place SQL lives
//   schemas/       Zod contracts -> validation + types + OpenAPI, one source

import { OpenAPIHono } from "@hono/zod-openapi";
import { Scalar } from "@scalar/hono-api-reference";
import type { Db } from "./db/client.ts";
import { createHealthRoutes } from "./routes/health.ts";
import { createPrimingIntentRoutes } from "./routes/priming-intent.ts";
import { createSceneIntentRoutes } from "./routes/scene-intent.ts";
import { createSessionRoutes } from "./routes/sessions.ts";
import { createSpeechRoutes } from "./routes/speech.ts";
import { createTestSupportRoutes } from "./routes/test-support.ts";
import { createVoiceCommandRoutes } from "./routes/voice-command.ts";
import { createStubAdapters, type VoiceAdapters } from "./voice/index.ts";

export interface AppDeps {
  db: Db;
  /** Surfaced by /api/health; ADR 0004 uses it to confirm the live build. */
  version: string;
  /** Enables POST /api/test/reset. Only the E2E stack sets this. */
  e2eSupport?: boolean;
  /**
   * STT/TTS/LLM adapters. Defaults to the scripted stubs because no provider
   * is selected yet; tests get the same deterministic doubles by default.
   */
  voice?: VoiceAdapters;
}

export function createApp({
  db,
  version,
  e2eSupport = false,
  voice = createStubAdapters(),
}: AppDeps): OpenAPIHono {
  const app = new OpenAPIHono({
    // Schema rejections become the same ApiError shape the rest of the API
    // uses, so a client has exactly one error format to handle.
    defaultHook: (result, c) => {
      if (result.success) return;

      const fields: Record<string, string> = {};
      for (const issue of result.error.issues) {
        const key = issue.path.join(".") || "_";
        // Keep the first message per field; later issues on the same field are
        // usually consequences of the first.
        fields[key] ??= issue.message;
      }

      return c.json({ error: "请求参数校验失败", fields }, 400);
    },
  });

  app.route("/api", createHealthRoutes(db, version));
  // Before a session exists there is no turn to post to; this is the one
  // spoken path that runs on the scene picker (AC-2 / PRD F02).
  app.route("/api", createSceneIntentRoutes(db, voice));
  // Tied to an existing session at scene_priming; no evidence or summary row.
  app.route("/api", createPrimingIntentRoutes(db, voice));
  // Brake / fatigue / replay commands; no evidence and no stage change.
  app.route("/api", createVoiceCommandRoutes(db, voice));
  // Scripted lines in the provider voice; 204 in stub mode (browser speaks).
  app.route("/api", createSpeechRoutes(db, voice));
  // The turn endpoint consumes the adapters; keeping them an explicit
  // dependency (rather than a module singleton) lets tests inject failures
  // without touching process env.
  app.route("/api", createSessionRoutes(db, voice));

  // Test-support routes exist ONLY in the E2E stack. The flag is an explicit
  // construction argument, so what gets exposed is decided by reviewed code
  // rather than an ambient environment variable.
  app.use("/api/test/*", async (c, next) => {
    if (!e2eSupport) return c.json({ error: "未找到该接口" }, 404);
    await next();
  });
  app.route("/api", createTestSupportRoutes(db, voice));

  // The machine-readable contract. Generated from the same schemas that
  // validate at runtime, so it can never describe an endpoint that does not
  // behave that way. doc31(), not doc(): 3.1 syntax, correct nullable handling.
  app.doc31("/openapi.json", {
    openapi: "3.1.0",
    info: {
      version,
      title: "LifeWords API",
      description: "接收来电场景教学 Bridge。Schema 即契约：校验、类型、文档三者同源。",
    },
    tags: [
      { name: "Health", description: "健康检查（uptime 探针）" },
      { name: "Sessions", description: "会话建立、SSE 事件流、会话结束" },
      { name: "Test support", description: "仅 E2E 栈可达的测试辅助" },
    ],
  });

  // The human-readable counterpart: an interactive console at /docs.
  app.get("/docs", Scalar({ url: "/openapi.json", pageTitle: "LifeWords API" }));

  // Unknown /api/* paths get the standard error body rather than Hono's text
  // 404. Non-API paths are the SPA's business, and Vite serves them in dev.
  app.notFound((c) =>
    c.req.path.startsWith("/api/")
      ? c.json({ error: "未找到该接口" }, 404)
      : c.text("Not Found", 404),
  );

  app.onError((err, c) => {
    // Never leak stack traces to the client; observability is server-side.
    console.error("unhandled API error", err);
    return c.json({ error: "服务器内部错误" }, 500);
  });

  return app;
}
