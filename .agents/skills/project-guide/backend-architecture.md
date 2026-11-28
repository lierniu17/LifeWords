# 后端架构

与 [frontend-architecture.md](./frontend-architecture.md) 同级。总览见
[architecture.md](./architecture.md)。

## 一条主线

**四层，依赖只指向内部。**

```
routes/         HTTP + OpenAPI 声明   ← 唯一知道状态码的一层
   ↓
services/       业务规则               ← 禁止 import 任何 HTTP 类型
   ↓
repositories/   唯一访问数据库的地方    ← 返回领域对象，不返回数据库行
   ↓
db/schema.ts    Drizzle 表定义         ← migration + 行类型同源
schemas/        Zod 契约               ← 校验 + 类型 + OpenAPI 同源
```

两处"同源"是同一个原则在两端的应用：**一份定义派生出多个产物，就不会有两份手写的
东西互相漂移**。前端是 Zod（校验/类型/文档），数据层是 Drizzle（migration/行类型）。

借了整洁架构里真正值钱的那条约束（依赖倒置），但**没有**引入实体／值对象／聚合根
那一整套形式 —— 一期一个场景、三个工具的规模撑不起，照抄出去只会变成"四层目录里五个
三行文件"的过度设计。等业务真的复杂到需要，再引入不迟。

## 目录

```
apps/api/
├── src/
│   ├── app.ts                      app 装配 · defaultHook · /openapi.json · /docs
│   ├── index.ts                    Node 入口：读 env、开 socket、优雅关池
│   ├── routes/
│   │   ├── sessions.ts             建立会话 · SSE 事件流 · 结束会话
│   │   ├── health.ts               GET /api/health（见下）
│   │   └── test-support.ts         仅 E2E 挂载（见下）
│   ├── services/
│   │   ├── session-service.ts      会话生命周期 + ServiceResult
│   │   ├── tools/                  三个 MCP 风格工具 + 注册表
│   │   ├── voice-turn-service.ts   STT 重试 / TTS 缓存 / 双失败暂停
│   │   ├── rate-limit-service.ts   四维限流（计数落表）
│   │   └── telemetry-service.ts    埋点写入
│   ├── repositories/               Drizzle 查询，返回领域对象；证据/摘要只追加
│   ├── db/
│   │   ├── client.ts               pg Pool + drizzle
│   │   └── schema.ts               Drizzle 表定义（**表结构的真源**）
│   ├── schemas/                    Zod：一份定义产出校验/类型/OpenAPI
│   └── voice/                      STT/TTS/LLM 桩 + 真实空壳
├── drizzle.config.ts
├── migrations/                     由 db:generate 从 schema.ts 生成
│   ├── 0000_*.sql
│   └── meta/                       drizzle-kit 的快照与 journal
└── test/                           路由 · 契约 · 服务层（一次性 PostgreSQL）
```

## 每层的硬约束

| 层 | 禁止 | 为什么 |
| --- | --- | --- |
| `routes/` | SQL、业务规则、手写校验 | schema 已在 handler 之前挡掉非法输入，handler 只会看到合法数据 |
| `services/` | `Response` / 状态码 / Hono context | 这样它才能被 queue consumer、cron、RPC 复用 —— 那些场景没有 Request |
| `repositories/` | HTTP 概念；导出数据库行类型 | 换库、改列名、加索引不外溢；"没找到"用 `null` 表达，不是 404 |
| `db/schema.ts` | HTTP、业务规则 | 只描述表结构；它是 migration 和行类型的共同来源 |
| `schemas/` | HTTP、SQL | 只描述数据 |

## services 为什么用结果联合而不是抛异常

```ts
type ServiceResult<T> = { ok: true; value: T } | { ok: false; reason: "not_found" }
```

"没找到"是这个领域的**正常结果**，不是异常。编码进返回类型，路由就不可能忘记处理
—— 编译器会检查。状态码的映射只发生在 routes 层，这是它唯一的职责。

`test/tool-service.test.ts` 与 `test/session-service.test.ts` 是这套分层不是装饰品的
证据：整个文件没有 Request、没有 Response、没有状态码。哪天 service 开始 import
HTTP 类型，那些测试会直接编译不过。

## 业务规则放哪：一个真实例子

"推进阶段前必须能力验证通过"是**业务规则**，不是 HTTP 的事也不是 SQL 的事。
所以它在 `services/tools/advance-stage.ts`：

- 工具先读 `scene_progress` 与当前字/阶段的证据
- 判定用 `@app/shared` 的 `isUnitVerified` / `transitionStage`，不在这里重写
- 通过才写新进度并返回下一 `TeachingUnit`
- 兜底梯级耗尽时只做**字级** rollover（标记挣扎字），不冒充阶段推进

放在 services 的收益很具体：评测脚本与未来的恢复路径复用同一个工具，
"没验证就推进"的口子只可能开在一个地方；如果这段逻辑写在 route 里，另一条入口会静默绕过。

## 表结构：定义在哪、怎么改

**真源是 `src/db/schema.ts`**（Drizzle），不是 `.sql` 文件。改表的流程：

```bash
# 1. 改 src/db/schema.ts
pnpm --filter @app/api db:generate       # 生成 migrations/NNNN_*.sql
pnpm --filter @app/api db:migrate:local  # 应用到 DATABASE_URL 指向的 PostgreSQL
```

**分工**：drizzle-kit 既生成 SQL 也负责应用（`drizzle-kit migrate`）。不用
`drizzle-kit push` —— 测试与 E2E 读的是 `migrations/`，push 会让两边的表结构悄悄分叉。
测试库由 `test/test-database.ts` 用同一个 migrator 建表，因此 schema 与测试永不失配。

### 为什么用 ORM 而不是裸 SQL

原先是手写 SQL 字符串。参数化查询本身没有注入风险，但有三个弱点，其中前两个是
**静默**的：

1. SQL 字符串没有类型检查，表名列名写错要到运行时才炸
2. 行类型（`SessionRow`）是手写的，和 `.sql` 靠人保持一致 —— 改了列名忘了改类型，
   TS 编译照样通过
3. `saveSceneProgress` 需要拼动态 SQL（`SET ${sets.join(", ")}`），是"后来有人把用户输入
   拼进去"的经典起点

现在这三个都消失了：行类型由 `$inferSelect` 推导，改列名会在**所有引用处**编译报错
（实测：改一个列名产生 3 处 error），部分更新由对象字面量表达而不是字符串拼接。

代价是多一层抽象和一个依赖；复杂查询偶尔要用 `sql\`\`` 逃生，那是可以接受的出口。

## 数据建模的两个决定

**`session_summaries` 里的数组是快照**，不是 join 出来的视图。会话摘要是**历史**：
学习者的挣扎字、兜底次数当时是什么，就永远是什么；后续改内容或改进度不能篡改历史。
`mastery_evidence` 同理只追加，仓储层刻意没有 update/delete 导出。

**时间在 SQL 里用 `timestamptz`，在领域对象里用 epoch 毫秒。** 跨端契约
（`MasteryEvidence.timestamp`、`SessionSummary.date`）是 `number`；repository 在边界上
做 `Date ↔ number` 的转换。这样数据库侧能正确比较与索引，浏览器侧不必解析时区。

**布尔用 PostgreSQL 原生 `boolean`**：读写都是 true/false，没有 0/1 的中间形态。

## 路由顺序有一处坑

静态段必须注册在动态段之前。本仓库目前 `/sessions`（静态）与
`/sessions/{sessionId}/events`（动态）不冲突，但以后加 `/sessions/current` 这类
路径时，要放在 `/sessions/{sessionId}` 之前，否则会被当成 id 捕获。

## API 文档 = 可执行契约

后端没有 Storybook 那样的视觉画廊，因为接口不是视觉的。它的对应物是**可执行契约**：

- `schemas/` 里一份 Zod schema 同时产出**运行时校验、TS 类型、OpenAPI spec、交互式文档**
- `/openapi.json` —— 机器可读契约，可用于客户端 codegen
- `/docs` —— Scalar 交互式控制台，能读能试（等价于 Storybook 之于组件）

**关键在于它不会腐烂**：文档是从做校验的那份 schema 生成的，所以它描述的行为
必然就是真实行为。`test/openapi.test.ts` 直接对文档做断言 —— 有人加了没 schema 的
路由、或改了字段名，测试就红。

用 `app.doc31()` 而不是 `app.doc()`，原因见 [gotchas.md](./gotchas.md)。

## 校验规则同源

限流阈值、教学判定、证据摘要规则写在 `@app/shared`，浏览器和 Bridge 执行同一条。收益很实际：空标题在前端
就被拦住不必往返，而后端仍然独立校验，不信任客户端。

schema 层统一返回 **400 + `{ error, fields }`**（`index.ts` 的 `defaultHook`），
所以客户端只需处理一种错误格式。

## 测试专用路由

`routes/test-support.ts` 提供 `POST /api/test/reset` 清空所有表，**只在
`E2E_SUPPORT === "1"` 时可达**（`createApp({e2eSupport})` 显式注入，不嗅探环境）。

为什么需要它：E2E 每个 spec 要从空库开始，而证据与会话摘要**只追加**（设计如此，
它们是历史）—— 走公开 API 清不掉，跨 spec 累积后断言开始命中多条记录。

为什么做成路由而不是让测试直连数据库：直连会让测试耦合到表结构，并绕过整个分层。
走路由则和其他请求同一条路径，且数据库访问仍然只在 repository 里。

清哪些表**不手写**：repository 从 `db/schema.ts` 里自动收集所有表，用一条
`TRUNCATE ... RESTART IDENTITY CASCADE` 清空。加了新表、加了外键都不用回来改它。
前提是**所有表都声明在 `db/schema.ts` 里**（这本来就是真源规则）。

## 健康检查

`GET /api/health` 是骨架的一部分（实例化后保留）：PostgreSQL 能查询时 200
`{ ok: true, db: "ok" }`，不能时 503 `{ ok: false, db: "error" }`。四层照常分：route 只映射状态码，service 定义
"健康 = 数据库应答"，repository 做 `select 1`。不鉴权 —— uptime 探针没有凭据，响应里也
没有可泄漏的东西。它是 E2E 栈的就绪探针，也是 [operations.md](./operations.md)
发布后观察清单的第一项。以后加了别的关键依赖（队列、对象存储），在 schema 里加字段，不改 `db` 的含义。

## 加一个接口的顺序

1. `@app/shared` 加线上类型（前后端都需要才加）
2. `db/schema.ts` 改表结构，然后 `pnpm --filter @app/api db:generate` 生成 migration
3. `schemas/` 定 Zod 契约
4. `repositories/` 用 Drizzle 写查询，返回领域对象
5. `services/` 写业务规则，返回 `ServiceResult`
6. `routes/` 用 `createRoute` 声明，映射状态码
7. `test/` 补路由测试 + 契约断言；有业务规则就补服务层测试
