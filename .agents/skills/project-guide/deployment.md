# 本地运行与部署边界

总览见 [architecture.md](./architecture.md)。排障见 [operations.md](./operations.md)。

## 一期不部署云端

spec「不在范围内」明确排除了云端部署：平台、域名、HTTPS、云端 PostgreSQL 实例、
生产密钥管理都不做。因此本仓库**没有** `wrangler`、`deploy:*`、`rollback:*` 或
`logs:*` 命令 —— 那些属于模板的 Cloudflare 版本，已被 ADR 0001 取代。

一期只有一种运行形态：**本机 docker compose 提供 PostgreSQL，Node 进程提供 API**。

```
┌────────────────────────────┐
│ docker compose             │
│   postgres:16  :5432       │  ← 唯一的持久库（ADR 0004：没有 stage 库）
└─────────────┬──────────────┘
              │ DATABASE_URL
┌─────────────▼──────────────┐        ┌──────────────────┐
│ Node API  :8787            │◄───────┤ Vite  :5173      │
│ tsx watch src/index.ts     │  /api  │ SPA + dev proxy  │
│ /docs  /openapi.json       │        └──────────────────┘
└────────────────────────────┘
```

## 起停

```bash
docker compose up -d postgres     # 起库；首次会建 volume
pnpm db:migrate:local             # 应用 migrations/
pnpm dev                          # API :8787 + Vite :5173
```

- API 入口是 `apps/api/src/index.ts`，`PORT` 默认 `8787`。
- 健康检查：`curl -fsS http://127.0.0.1:8787/api/health` →
  `{"ok":true,"db":"ok","version":"0.0.0"}`。
- 停库：`docker compose down`（保留数据）。compose 项目名固定为 `lifewords`，所有 worktree
  共用同一个库；在任何一个 worktree 里跑 `down -v` 都会删掉它，**先备份再用**。

## 环境变量

见根目录 `.env.example`：

| 变量 | 默认 | 作用 |
| --- | --- | --- |
| `DATABASE_URL` | `postgres://lifewords:lifewords@127.0.0.1:5432/lifewords` | 唯一持久库 |
| `PORT` / `HOST` | `8787` / `127.0.0.1` | API 监听 |
| `E2E_SUPPORT` | `0` | 置 `1` 才挂 `POST /api/test/reset`；只给 E2E 栈 |
| `VOICE_ADAPTER` | `stub` | `stub` 用脚本化假适配器；`real` 走阿里云 ISI，缺密钥时拒绝启动 |
| `ALIYUN_ACCESS_KEY_ID` / `ALIYUN_ACCESS_KEY_SECRET` / `ALIYUN_NLS_APPKEY` | 无 | 仅 `real` 需要；`pnpm dev` 从根目录 `.env` 读，每个 worktree 各有一份 |

**不要**把 `E2E_SUPPORT=1` 指向你关心的开发库 —— reset 路由会 TRUNCATE 所有表。

## 测试与评测用的数据库

测试**不用**上面这个持久库：

- `apps/api/test/test-database.ts` 每次运行创建唯一命名的数据库、跑真实
  `migrations/`、结束后 `DROP DATABASE`。
- `tests/e2e/boot.ts` 为每个 slot 创建一个一次性 PostgreSQL 库。
- `pnpm eval:scene phone-call` 同样建临时库，跑完即删。

所以 `pnpm test:service` / `test:api` / `eval:scene` 可以随时并行跑，不会碰到
你在 `pnpm dev` 里积累的学习记录。

## 后续期次

接真实语音服务商时，密钥只留在 Bridge 进程环境里（`PRD 4.3`），不下发浏览器；
浏览器直连所用的是短时 token。云端部署方案届时另立 spec 与 ADR。
