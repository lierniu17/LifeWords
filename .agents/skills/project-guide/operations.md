# 本地排障：观察、诊断、恢复

运行方式见 [deployment.md](./deployment.md)。一期没有线上环境，这一篇只覆盖本机。

下文命令都在仓库根目录跑。

## 信号：本机正在发生什么

| 信号 | 怎么看 | 回答什么 |
| --- | --- | --- |
| **健康检查** | `curl -fsS http://127.0.0.1:8787/api/health` | API 在线、PostgreSQL 可查询吗？200 `{"ok":true,"db":"ok"}`；数据库不可用时 503 |
| **API 日志** | 运行 `pnpm dev:api` 的终端 | 未捕获异常、`health.db_error`、`telemetry.write_failed` 都写成单行 JSON |
| **接口契约** | 浏览器打开 `http://127.0.0.1:8787/docs` | Scalar 控制台，直接读/试当前 OpenAPI |
| **数据库** | `docker compose exec postgres psql -U lifewords -d lifewords` | 看 `sessions`、`mastery_evidence`、`session_summaries`、`rate_limit_counters`、`telemetry_events` |
| **测试库** | `psql "postgres://lifewords:lifewords@127.0.0.1:5432/postgres" -c '\l'` | 是否有残留的 `lifewords_test_*` / `lifewords_e2e_*` 库 |

**日志写成结构化 JSON 对象**，字段才能被筛：

```ts
console.error(JSON.stringify({ event: "tool.call_failed", tool: name, message: err.message }));
```

不要写 `console.error("failed: " + err)` —— 只能全文搜。**不要把语音内容、token、
学习者隐私写进日志**；原始音频本身就不落盘（AC-29）。

## 常见症状

### `/api/health` 返回 503

1. `docker compose ps` 看 postgres 是否 healthy。
2. `docker compose logs postgres` 看启动错误或连接数耗尽。
3. 确认 `DATABASE_URL` 的库名/端口与 compose 一致。
4. 迁移没跑过时 API 能启动但表不存在：`pnpm db:migrate:local`。

### 限流意外触发

`rate_limit_counters` 是**故意持久**的（重启不清零，AC-28）。本地反复调试时可能把
某个 `learner_id` 的当日额度用完。查看：

```sql
SELECT bucket, count, updated_at FROM rate_limit_counters ORDER BY updated_at DESC;
```

清掉本地调试数据（**只对本地持久库做**）：

```sql
TRUNCATE TABLE rate_limit_counters, sessions, mastery_evidence, session_summaries,
  scene_progress, telemetry_events, session_events, learners RESTART IDENTITY CASCADE;
```

或换一个 `learner_id`。

### SSE 断线后重复播放

事件 id 是会话内自增序号，重连靠 `Last-Event-ID`。检查：
- 客户端是否把 SSE `id:` 原样回传；
- `GET /api/sessions/{id}/events?follow=0` 是否只返回该 id 之后的事件；
- `session_events` 是否有断号（不会影响续传，但值得知道）。

测试里 `test/sessions-sse.test.ts` 钉住了续传与去重。

### 测试库残留

被中断的测试可能留下 `lifewords_test_*`。确认没有进程连接后删除：

```sql
SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname LIKE 'lifewords_test_%';
DROP DATABASE "lifewords_test_<pid>_<ts>";
```

不要手动删正在被测试使用的库。

## 恢复杠杆

| 情况 | 动作 |
| --- | --- |
| 代码回归 | `git revert` 或回到上一个 commit；没有线上版本可回滚 |
| 本地库结构坏了 | 先备份：`docker compose exec -T postgres pg_dump -U lifewords -Fc lifewords > ../lifewords.dump`。这是所有 worktree 共用的唯一持久库，确认可以丢弃或有备份后，`docker compose down -v` 再重新 `up -d postgres` + `pnpm db:migrate:local` |
| 只清业务数据 | 上面的 TRUNCATE 清单；`learners` 也在内，会重置限流分区 |
| 语音适配器疑似坏了 | 看 API 日志的 `voice.provider_error`（服务商报错）和 `voice.bad_audio`（格式不对）；先切回 `VOICE_ADAPTER=stub` |

一期没有 stage 环境，也没有 production 发布动作。**任何清库/删卷操作只对本机执行。**
