# 后端用 Node.js + PostgreSQL，不用模板的 Workers + D1

工程基线沿用 `ai-native-template`（monorepo、四层后端、五层测试、Storybook 前端），唯独后端运行时与数据库偏离：Bridge 跑在 Node.js + Hono 上，数据存 PostgreSQL（Drizzle pg 方言），而不是模板默认的 Cloudflare Workers + D1。

理由是会话期间要维持 SSE 长连接、承载多轮 Agent 编排与语音代理，Workers 的运行时约束会让这些都变形；同时二期 L4 语义记忆要用 pgvector，PostgreSQL 与它同库可以直接用。代价是模板的 wrangler 部署、日志、回滚、D1 Time Travel 全部作废，需要按 Node + PostgreSQL 重写，这部分工作量是主动接受的。

**Considered Options**: 继续用 Workers + D1（零改造，但推翻 PostgreSQL 决定，且拿不到 pgvector）；Workers + PostgreSQL via Hyperdrive（保留部署流程，但运行时约束仍在）。
