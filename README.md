# LifeWords

面向成年文盲的语音优先识字产品。一期做「接听来电」场景的完整教学闭环：
听音选形验证、三级兜底、点亮卡片与会话摘要。

- 术语表：[CONTEXT.md](./CONTEXT.md)
- 一期产品需求：[prd/phase-1-mvp.md](./prd/phase-1-mvp.md)
- 一期实现规格：[docs/specs/2026-11-27-phase-1-call-answering-session.md](./docs/specs/2026-11-27-phase-1-call-answering-session.md)
- 架构决策：[docs/adr/](./docs/adr/)
- 设计系统：[DESIGN.md](./DESIGN.md)

## 技术栈

Node.js 22 · Hono · Zod + `@hono/zod-openapi` · Drizzle ORM · PostgreSQL 16 ·
React 19 + Vite + TanStack Router/Query + Tailwind 4 · Storybook · Vitest ·
pnpm workspace。

后端四层：`routes → services → repositories → db/schema.ts`，`schemas/` 提供
校验/类型/OpenAPI 的单一真源。教学判定纯函数在 `packages/shared`，前后端共用。

## 快速开始

前提：Node.js ≥ 20、pnpm 10、Docker。

```bash
# 1. 依赖
pnpm install

# 2. 本机唯一的持久库（ADR 0004：不设 stage，也没有云端部署）
docker compose up -d postgres

# 3. 应用迁移
pnpm db:migrate:local

# 4. 开发
pnpm dev          # API http://127.0.0.1:8787 + 前端 http://127.0.0.1:5173
```

- API 文档：<http://127.0.0.1:8787/docs>（机器可读：`/openapi.json`）
- 健康检查：`curl -fsS http://127.0.0.1:8787/api/health`
- 默认语音适配器是脚本化桩；`VOICE_ADAPTER=real` 走阿里云 ISI，密钥写在 `.env`（`pnpm dev` 会读）。
- 环境变量示例见 [`.env.example`](./.env.example)。

## 测试

测试全部跑在**一次性 PostgreSQL** 上：每次运行建库、应用真实 `migrations/`、
结束即删。它们不会碰 `pnpm dev` 的持久库。

```bash
pnpm lint             # Biome
pnpm tokens:check     # DESIGN.md 与 styles.css 的 @theme 是否同步
pnpm typecheck        # 根 + 各包
pnpm test:unit        # ① 纯函数（shared + web node）
pnpm test:service     # ③ 服务层，无 HTTP
pnpm test:api         # ④ 路由/契约 + SSE 续传 + 评测脚本
pnpm test:stories     # ② Storybook play()
pnpm test:all         # lint + tokens + typecheck + ①③④ + ② + ⑤b
```

端到端：

```bash
pnpm e2e:boot         # 起真实本地栈（一次性库），供 chrome-devtools 跑 BOT-n
pnpm e2e:regression   # Playwright 主流程回归（目前为空，--pass-with-no-tests）
```

评测：

```bash
pnpm eval:scene phone-call
```

输出每条用例的轨迹断言（`advance_stage` 只在验证通过后推进、证据与转写一致、
无重复相同参数的空操作调用），并保留 `pass^k` 字段标注「待真实链路」。

## 目录

```
apps/
  api/        Node + Hono + PostgreSQL（后端四层、会话/SSE、三个工具、限流、语音桩）
  web/        React SPA + Storybook（组件从批次 3 开始）
packages/
  shared/     跨端契约、教学判定纯函数、限流与语音适配接口
tests/
  e2e/        真实栈 boot 与主流程回归
  evals/      轨迹评测用例与 runner
docs/         spec、ADR、设计探索
```

## 一期的边界

不做：登录/账号、云端部署、真实语音服务商、pass^k 门槛、复习与掌握判定、
多场景、管理后台。详见 spec 的「不在范围内」。
