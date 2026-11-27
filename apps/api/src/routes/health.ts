// Routes layer — the public health probe.
//
// Unauthenticated by design: an uptime monitor has no credentials, and the body
// reveals nothing beyond "up / database reachable / which version". It is the
// target of ADR 0004's post-release check.

import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import type { Db } from "../db/client.ts";
import { HealthSchema } from "../schemas/health.ts";
import { checkHealth } from "../services/health-service.ts";

const json = "application/json";

const healthRoute = createRoute({
  method: "get",
  path: "/health",
  tags: ["Health"],
  summary: "健康检查",
  description:
    "Bridge 在线且 PostgreSQL 可查询时返回 200；数据库不可用时返回 503。body 带版本号，供发布后核对与 uptime 探针使用。",
  responses: {
    200: { content: { [json]: { schema: HealthSchema } }, description: "健康" },
    503: { content: { [json]: { schema: HealthSchema } }, description: "数据库不可用" },
  },
});

export function createHealthRoutes(db: Db, version: string): OpenAPIHono {
  return new OpenAPIHono().openapi(healthRoute, async (c) => {
    const health = await checkHealth(db, version);
    return health.ok ? c.json(health, 200) : c.json(health, 503);
  });
}
