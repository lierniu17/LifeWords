// Test-support routes. NOT mounted in production.
//
// The E2E layer needs each spec to start from a known-empty database. Rather
// than let tests reach into PostgreSQL directly (which would couple them to the
// table structure and bypass the layering), the reset is a route: it goes
// through the same stack as everything else, and it is only reachable when the
// app is constructed with e2eSupport: true.

import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import type { Db } from "../db/client.ts";
import { truncateAll } from "../repositories/test-support-repository.ts";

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

export function createTestSupportRoutes(db: Db): OpenAPIHono {
  return new OpenAPIHono().openapi(resetRoute, async (c) => {
    await truncateAll(db);
    return c.body(null, 204);
  });
}
