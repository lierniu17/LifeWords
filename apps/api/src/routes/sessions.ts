// Routes layer — session establishment, SSE event stream and session end.
//
// HTTP lives ONLY here: the service returns unions, this file maps them to
// status codes. The SSE endpoint is the one place that knows about
// `Last-Event-ID`, because that is an HTTP concept.

import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { Context } from "hono";
import { streamSSE } from "hono/streaming";
import type { Db } from "../db/client.ts";
import { AgentEventSchema, EventStreamQuerySchema } from "../schemas/events.ts";
import {
  ApiErrorSchema,
  CreateSessionInputSchema,
  CreateSessionResponseSchema,
  EndSessionInputSchema,
  RateLimitedResponseSchema,
  SessionSummarySchema,
} from "../schemas/sessions.ts";
import { eventsAfter } from "../services/session-event-service.ts";
import {
  currentProgress,
  finishSession,
  loadSession,
  startSession,
} from "../services/session-service.ts";

const json = "application/json";
const sse = "text/event-stream";

const SessionParamsSchema = z.object({
  sessionId: z
    .string()
    .min(1)
    .openapi({ param: { name: "sessionId", in: "path" } }),
});

const createSessionRoute = createRoute({
  method: "post",
  path: "/sessions",
  tags: ["Sessions"],
  summary: "建立会话",
  description:
    "前端携带本机生成的 learner_id。Bridge 只把它当数据分区键，不校验身份（AC-1）。超限时返回 429 + 可直接朗读的友好文案（AC-28）。",
  request: {
    body: { content: { [json]: { schema: CreateSessionInputSchema } } },
  },
  responses: {
    201: {
      content: { [json]: { schema: CreateSessionResponseSchema } },
      description: "会话已建立",
    },
    400: { content: { [json]: { schema: ApiErrorSchema } }, description: "参数校验失败" },
    404: { content: { [json]: { schema: ApiErrorSchema } }, description: "未知场景" },
    429: {
      content: { [json]: { schema: RateLimitedResponseSchema } },
      description: "超出限流（文案可直接朗读）",
    },
  },
});

const streamRoute = createRoute({
  method: "get",
  path: "/sessions/{sessionId}/events",
  tags: ["Sessions"],
  summary: "会话事件流（SSE）",
  description:
    "每条事件带自增 id。重连时浏览器发送 Last-Event-ID，服务端只补发之后的 id，不重复已送达内容（AC-23）。done 事件返回点亮字集合，不返回下一步选项。",
  request: {
    params: SessionParamsSchema,
    query: EventStreamQuerySchema,
    // HTTP header names are case-insensitive; keeping the key in kebab case
    // avoids zod-openapi's "conflicting parameter name" check.
    headers: z.object({
      "last-event-id": z.string().optional(),
    }),
  },
  responses: {
    200: {
      content: { [sse]: { schema: AgentEventSchema } },
      description: "事件流",
    },
    404: { content: { [json]: { schema: ApiErrorSchema } }, description: "会话不存在" },
  },
});

const endSessionRoute = createRoute({
  method: "post",
  path: "/sessions/{sessionId}/end",
  tags: ["Sessions"],
  summary: "结束会话",
  description:
    "写入一条 SessionSummary（追加写，words_mastered 恒为空），推入 done 事件并返回摘要。重复调用返回同一条摘要，不重写历史。",
  request: {
    params: SessionParamsSchema,
    body: { content: { [json]: { schema: EndSessionInputSchema } } },
  },
  responses: {
    200: { content: { [json]: { schema: SessionSummarySchema } }, description: "会话摘要" },
    400: { content: { [json]: { schema: ApiErrorSchema } }, description: "参数校验失败" },
    404: { content: { [json]: { schema: ApiErrorSchema } }, description: "会话不存在" },
  },
});

function clientIp(c: Context): string | null {
  // Behind a trusted proxy this is the caller's address. In local dev it is
  // absent, and the IP dimension is simply skipped.
  const forwarded = c.req.header("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return c.req.header("x-real-ip") ?? null;
}

function parseAfter(value: string | undefined): number {
  if (!value) return 0;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function createSessionRoutes(db: Db): OpenAPIHono {
  const routes = new OpenAPIHono();

  routes.openapi(createSessionRoute, async (c) => {
    const body = c.req.valid("json");
    const result = await startSession(db, {
      learnerId: body.learner_id,
      sceneId: body.scene_id,
      ip: clientIp(c),
    });

    if (!result.ok) {
      if (result.reason === "unknown_scene") {
        return c.json({ error: `未知场景：${body.scene_id}` }, 404);
      }
      return c.json(
        {
          error: result.message,
          dimension: result.dimension,
          voice_text: result.message,
        },
        429,
      );
    }

    return c.json(
      {
        session_id: result.session.session_id,
        learner_id: result.session.learner_id,
        scene_id: result.session.scene_id,
        status: result.session.status,
        last_event_id: result.lastEventId,
      },
      201,
    );
  });

  routes.openapi(streamRoute, async (c) => {
    const { sessionId } = c.req.valid("param");
    const session = await loadSession(db, sessionId);
    if (!session) return c.json({ error: "会话不存在" }, 404);

    const query = c.req.valid("query");
    // Read the raw header rather than the validated copy: header casing is
    // case-insensitive and Hono normalises it, while the OpenAPI schema below
    // still documents the parameter.
    const headerId = c.req.header("last-event-id");
    const after = parseAfter(headerId);
    const follow = query.follow !== "0";

    // Tell the browser to reconnect after one second; AC-23 asks for recovery
    // within two. This is a transport hint, not a server policy.
    return streamSSE(c, async (stream) => {
      let cursor = after;
      let finished = false;
      let aborted = false;
      stream.onAbort(() => {
        aborted = true;
      });

      while (!aborted && !finished) {
        const batch = await eventsAfter(db, sessionId, cursor);
        for (const stored of batch) {
          await stream.writeSSE({
            id: stored.event.id,
            event: stored.event.type,
            data: JSON.stringify(stored.event),
            retry: 1000,
          });
          cursor = stored.seq;
          if (stored.event.type === "done") finished = true;
        }

        if (!follow || finished || batch.length === 0) {
          // In replay mode we stop after the first batch. In follow mode an
          // empty batch means "caught up" — poll again unless the session is
          // already over, which is always signalled by a done event.
          if (!follow) break;
          if (finished) break;
          await stream.sleep(150);
          continue;
        }

        if (!follow) break;
      }
    });
  });

  routes.openapi(endSessionRoute, async (c) => {
    const { sessionId } = c.req.valid("param");
    const body = c.req.valid("json");
    const result = await finishSession(db, sessionId, {
      reason: body.reason,
      silenceTimeouts: body.silence_timeouts,
      explicitFatigue: body.explicit_fatigue,
    });

    if (!result.ok) return c.json({ error: "会话不存在" }, 404);
    return c.json(result.summary, 200);
  });

  return routes;
}

/**
 * Resume header for batch 4 / BOT-4: the stored group boundary, never a
 * mid-word position (AC-24). Exposed as a small helper rather than an endpoint
 * so the UI can ask through the established session.
 */
export async function resumePoint(
  db: Db,
  learnerId: string,
  sceneId: string,
): Promise<{ group_index: number; word_index: number; stage: string } | null> {
  const progress = await currentProgress(db, learnerId, sceneId);
  if (!progress) return null;
  return {
    group_index: progress.group_index,
    word_index: progress.word_index,
    stage: progress.stage,
  };
}
