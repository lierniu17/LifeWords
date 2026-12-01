# 一期（MVP）：能学一次

> 产品背景见 [overview.md](overview.md)；后续期次见 [phase-2.md](phase-2.md)。

# 第一部分：需求

## 1. 目标与范围

**目标：能学一次。** 一个新用户拿到链接打开，不需要任何人帮忙，就能完整学完一次“打电话”场景：听语音引导 → 按 TeachingUnit 逐级推进 → 跟读/指认练习 → 听不清时有兜底 → 会话结束看到今天点亮的字卡。

“回来接着学”不属于一期：跨会话的复习、掌握判定、开场回顾都放到后续期次。

> **“点亮”≠“掌握”**：掌握判定要求跨会话（见 [phase-2.md](phase-2.md) 记忆系统），一期只有一次会话，因此一期的“点亮”含义是“本次会话中通过了能力验证”，不写入 `mastered_words`。

## 2. 访问方式：不做登录

- **链接即用**：任何人拿到链接（或扫码）都可以直接体验，没有注册、登录、验证码。
- **匿名身份**：首次打开时生成匿名 `learner_id`（UUID），存在浏览器本地（IndexedDB/localStorage）。它只用来把同一台设备上的 evidence 和会话摘要串起来，不关联任何个人信息。
- **身份丢失可接受**：清浏览器数据或换手机即视为新用户。一期目标是“能学一次”，这个代价可以接受；后续引入账号时再处理迁移。
- **防滥用**：链接公开意味着任何人都能触发 LLM 和语音调用，Bridge 层必须限流：单个 `learner_id` 和单个 IP 的会话数与并发上限、单次会话的时长与轮次上限（初始估算值见技术方案第 13 节，试点后调整）。

## 3. 验收标准

- 目标用户在无人协助下，从打开链接到看到点亮卡片，完整走完一次会话；
- 全程不出现“系统听不懂我”的死胡同：没听清或听不懂时一定落到选项式识别或图片指认；
- 首字延迟 ≤700ms；用户说“等一下”“我看看”时不被打断；
- 会话结束时 `MasteryEvidence` 和 `SessionSummary` 已写入，供后续期次使用；
- 评测集与 harness 就绪：`tests/evals/` 下 15–20 条用例（正常 / 扰动 / 对抗）全部跑通轨迹断言（`advance_stage` 只在能力验证通过后触发、证据与转写一致、无重复工具调用）。**pass^k（k=5）待真实语音链路接入后补做，并作为上线门禁**，不构成本期验收项。

## 4. 功能需求

| 编号 | 功能 | 优先级 | 一期范围 | 验收标准 |
|---|---|---|---|---|
| F01 | 语音对话（STT→LLM→TTS 流式） | P0 | 全部 | 首字延迟 ≤700ms；支持打断与轮次判断 |
| F02 | 场景卡片选择（语音+图片） | P0 | 仅“打电话”一张卡 | 用户可用语音或点击选择场景 |
| F03 | TeachingUnit 四阶段推进（场景铺垫 → 图标引导 → 文字优先 → 真实界面） | P0 | 全部四个阶段 | 出口条件为能力验证，非内容量；场景铺垫不教字，其余三个阶段教字/验证 |
| F04 | 实物卡片可视化成果展示 | P0 | 组末轻量确认 + 会话末完整回顾；最后的复述不计入任何判定；不做“下次去哪” | 每次会话结束展示点亮卡片 |
| F05 | STT 三档兜底（按是否命中预期说法） | P0 | 全部 | 没听清不出现“没听清”死胡同 |

F06–F11 见 [phase-2.md](phase-2.md)。

**亮卡的节奏**：组末是**轻的**——一张卡滑入 + 一句「这四个字你认得了」，两秒过去，不打断节奏；会话末是**重的**——15 张卡一起铺开、语音回顾、请用户自己念一个作为成果确认。四次完整庆祝会稀释最后的成就感，也撑不住 20 分钟的预算。最后那次复述**不计入任何判定**：念出来就夸，念不出来也照样结束，它服务的是成就感而不是验收。

**字图风格与来源**：具体字（接打电话听挂喂）用**实物照片**；抽象字（谁说回家断时通）用**界面局部截图 + 高亮**——它们在打电话语境里其实很具体：「谁」在来电界面的名字那一行，「断」在挂断按钮上，「时」在通话时长里。不用卡通插画：用户是成年人，卡通会有被当小孩对待的感觉。

素材生产分工：字图与场景铺垫图由 AI 生成后人工挑选；**界面截图必须用真机截屏，不能生成**——`real_interface` 检验的正是「回到真实手机上还认不认得」，用假界面验证迁移等于自己作弊；音频依赖最终选定的 TTS，在服务商确定后批量预合成。

**场景内容**：只有“打电话”1 个 Scene，`target_words` 15 个（接 打 电 话 听 挂 喂 断 时 通 说 回 家 谁 妈）。旅程只做「接听家人来电」：来电 → 认出是谁 → 接听 → 通话中 → 挂断。Scene / TeachingUnit 人工定义，Asset 按 overview 第 7 节的方式生产。`real_interface` 阶段需要额外准备“打电话”相关的真实界面截图（`ui_screenshot`），例如来电、拨号、通讯录界面。

**教学编排：按界面分区编组。** 15 个目标字按它们出现在来电界面的哪一块分成 4 组，每组独立走完 `icon_guided → text_priority → real_interface`；`scene_priming` 只在会话开头做一次。

| 组 | 对应画面 | 字 | 数量 |
|---|---|---|---|
| 1 | 屏幕亮了，有人叫你 | 谁、妈、家 | 3 |
| 2 | 接起来说话 | 接、喂、听、说 | 4 |
| 3 | 电话里的事 | 打、电、话、通 | 4 |
| 4 | 说完了，挂掉 | 挂、断、时、回 | 4 |

每组约 5 分钟，组末产出该组点亮的字卡。这样做的理由：全场景统一推进会让 20 分钟里没有任何反馈点；按字推进则每个字都重走铺垫，既啰嗦又打断「打电话」这件事的连贯性。

**不设入场评估**：会话从场景选择直接进入 `scene_priming`。一期不专门处理口音，没听懂统一走三档兜底；场景熟悉度在 `scene_priming` 中由 Agent 用一句话探测（如“您平时自己打电话吗？”），不熟悉时放慢铺垫节奏。

## 5. 非功能需求

- **延迟**：用户说完到 Agent 开始回应 ≤500–700ms。
- **可用性**：核心流程在低端安卓机 + 不稳定网络下可完成。
- **隐私**：语音数据不落盘持久化，仅用于当次会话 STT；模型 API 密钥不下发客户端；不收集任何个人身份信息。
- **可访问性**：所有视觉元素有语音等价物；按钮尺寸适配老年用户触控。
- **防滥用**：见第 2 节。

离线兜底不在一期范围。

## 6. 里程碑

| 阶段 | 周期 | 交付物 |
|---|---|---|
| M1 骨架验证 | 第1–2周 | “打电话”Scene 全链路跑通（含 STT 兜底） |
| M2 教学闭环 | 第3–4周 | 四阶段推进 + LearnerState 写入 + 会话闭合 |

## 7. 一期指标

一期只有单次会话，只看会话内指标：

- **会话完成率**：打开链接的用户中，走到点亮卡片的比例；
- **fallback 触发**：每次会话的 fallback 次数、各梯级分布；
- **首字延迟**、**STT 置信度分布**（只观察，不参与判定）、**工具调用失败率**。

掌握度、迁移、周活跃等跨会话指标见 [phase-2.md](phase-2.md)。

---

# 第二部分：技术方案

## 1. 系统架构总览

**架构模式**：PWA + Bridge + 级联语音管道。

```text
┌─────────────────────────────────────────────────┐
│              PWA (React 19 + Vite + TS)           │
│  ┌──────────┐ ┌──────────┐ ┌──────────────────┐  │
│  │ 音频采集  │ │ SSE 事件  │ │ 视觉渲染          │  │
│  │ AudioWork │ │ 处理器    │ │ (卡片/进度/截图)  │  │
│  └────┬─────┘ └────┬─────┘ └────────┬─────────┘  │
│       │            │                │            │
│       │ WebRTC     │ SSE            │ Service    │
│       │ (音频直连)  │ (事件流)        │ Worker     │
└───────┼────────────┼────────────────┼────────────┘
        │            │                │
        ▼            ▼                ▼
┌──────────────┐ ┌──────────────────────────────┐
│ 语音提供商    │ │   Bridge (Node.js + Hono + TS)  │
│ STT/LLM/TTS  │ │  ┌────────────────────────┐  │
│              │ │  │ Agent 状态机编排        │  │
│              │ │  │ thinking→tool_call→...  │  │
│              │ │  ├────────────────────────┤  │
│              │ │  │ RAG 检索服务            │  │
│              │ │  ├────────────────────────┤  │
│              │ │  │ 工具层 (MCP 风格)       │  │
│              │ │  ├────────────────────────┤  │
│              │ │  │ LearnerState 持久化     │  │
│              │ │  ├────────────────────────┤  │
│              │ │  │ 令牌签发/成本控制       │  │
│              │ │  └────────────────────────┘  │
└──────────────┘ └──────────────────────────────┘
```

**核心分工**：前端只做采集、渲染、中继；Bridge 是 Agent 编排和工具执行的唯一可信边界；音频流走 WebRTC 直连语音提供商降延迟，但所有教学决策和状态变更全走 Bridge。

### 1.1 工程基线：参考 ai-native-template

项目工程结构以 `ai-native-template`（本地路径 `C:\Users\91067\Desktop\workspace\ai-native-template`）为基线，**唯一的偏离是后端运行时与数据库**：

| 部分 | 做法 |
|---|---|
| 仓库 | 沿用模板的 pnpm monorepo：`apps/web`（PWA）、`apps/api`（Bridge）、`packages/shared`（跨端类型，含 `AgentEvent`、`SessionUIState`） |
| 前端 | 沿用模板：React 19 + Vite + TanStack Router/Query + Tailwind 4 + Storybook；组件三层（basics / composites / business）+ 页面模块 + 对接层。**不用 Next.js**：一期是纯客户端交互的 PWA，不需要 SSR；PWA 能力（Service Worker、manifest）在 Vite 上补 |
| 后端分层 | 沿用模板的四层：`db/schema.ts` → repositories → services → routes，Zod + `@hono/zod-openapi` 定契约。Agent 编排、三个工具、限流、令牌签发都按这四层落位 |
| **运行时（偏离）** | **Node.js + Hono**，不用 Cloudflare Workers。理由：会话期间要维持 SSE 长连接和多轮 Agent 编排，不受 Workers 的运行时约束 |
| **数据库（偏离）** | **PostgreSQL + Drizzle ORM**（pg 方言），不用 D1。phase-2 的 L4 语义记忆可直接用同库 pgvector |
| 测试 | 沿用模板的五层测试与 `pnpm test:all`、e2e:bot；后端的服务层/路由契约测试改为跑在真实 PostgreSQL 上（替代 `vitest-pool-workers` + D1） |
| 部署与运维（需重写） | 模板的 wrangler 部署、日志、`wrangler rollback`、D1 Time Travel 全部不适用，要按本地 Docker（Node + PostgreSQL）重写：`docker compose` 编排、`/api/health` 探针、`docker logs` 查日志、按镜像 tag 回滚、PostgreSQL 定期 `pg_dump` 备份。**持久数据库只有 production 一个**（见第 9 节）。**不设 stage 环境**：分支流为 feature → develop（本地全量测试通过）→ production，production 只收单个 feature 分支；人工验收在 production 上进行 |

## 2. 数据模型（四层）

### 2.1 Scene（场景）

```typescript
interface Scene {
  scene_id: string;
  life_context: 'phone_call' | 'market' | 'bus' | 'hospital' | 'wechat' | 'settings';
  prerequisite_scenes: string[];          // 前置场景依赖
  target_words: TargetWord[];             // 本场景教学目标字
  operation_steps?: OperationStep[];      // 涉及手机操作时的有序步骤
  mastery_criteria: MasteryCriterion;     // 场景掌握判定标准
  life_experience_prerequisites: string[];// 经验前置（非识字前置）
  sub_scene_decomposition?: SubScene[];   // 子场景拆分
  parallel_scene_analogies?: Analogy[];   // 平行场景类比
}

interface TargetWord {
  word: string;
  frequency_rank: number;   // 全局高频字排名，用于加权调度
  component_tags: string[]; // 部件构成，如 ["女","马"]
}

interface OperationStep {
  step_id: string;
  visual_target: string;    // 操作目标（图标/按钮）
  text_target: string;      // 绑定的文字识别目标
}
```

### 2.2 TeachingUnit（教学单元）

```typescript
interface TeachingUnit {
  unit_id: string;
  scene_id: string;
  stage: 'scene_priming' | 'icon_guided' | 'text_priority' | 'real_interface';
  agent_script: ScriptSegment[];          // 按分句组织，供流式 TTS
  visual_asset_refs: string[];            // 渲染素材引用
  expected_response: ExpectedResponse;    // Agent 期待的学习者回应
  fallback_prompt: FallbackLadder;        // 回退提示梯级
}

interface ScriptSegment {
  text: string;
  emphasis_word?: string;   // 当前强调的目标字
}

type ExpectedResponse =
  | { type: 'repeat_word'; target: string }
  | { type: 'identify_from_options'; options: string[] }
  | { type: 'free_speech' }
  | { type: 'confirm'; question: string };

interface FallbackLadder {
  level_1: string;   // 慢速重念一遍，并把目标字所在那一行放大
  level_2: string;   // 选项从 4 个减到 2 个，并高亮目标字所在位置
  level_3: string;   // 把图标加回来，退回 icon_guided 的呈现方式
}
```

### 2.3 Asset（原子素材）

```typescript
interface Asset {
  asset_id: string;
  asset_type: 'image' | 'audio_word' | 'audio_sentence' | 'ui_screenshot' | 'video';
  content_ref: string;          // CDN 地址
  semantic_tags: string[];      // 向量检索用语义标签
  text_anchor: string;          // 绑定的目标字/词
  component_tags?: string[];    // 部件标签（用于字族聚合）
  dialect_variant?: string;     // 预留：方言变体标记
}
```

### 2.4 LearnerState（学习者运行时状态）

```typescript
interface LearnerState {
  learner_id: string;                           // 一期：匿名 UUID，首次打开时生成并存本地
  mastered_words: Set<string>;                  // 一期不写入（掌握判定需跨会话）
  struggling_words: Set<string>;
  scene_progress: Map<string, SceneProgress>;
  evidence: Record<string, MasteryEvidence[]>;  // 按字索引的全部证据，供掌握判定与 SRS 使用
  next_scene_candidates: SceneCandidate[];      // 含 SRS 加权排序（后续期次）
  session_history: SessionSummary[];            // L2 中最近 N 次会话摘要的缓存
}

interface SceneProgress {
  current_stage: TeachingUnit['stage'];
  last_mastery_evidence: MasteryEvidence;
}

interface MasteryEvidence {
  session_id: string;                 // 所属会话，用于跨会话掌握判定
  stage: TeachingUnit['stage'];
  word: string;
  correct: boolean;                   // 本次听音选形是否选对（点亮判定的必要输入）
  fallback_level: 0 | 1 | 2 | 3;      // 本次用到第几级兜底，0 表示没用
  response_latency_ms: number;
  had_fallback: boolean;              // 等价于 fallback_level > 0，保留便于查询
  timestamp: number;
}
```

**四层分离理由**：Agent 的 `thinking / tool_call / teaching / review` 在不同粒度上操作——`thinking` 只看 LearnerState 和 Scene 掌握度，`tool_call` 去检索 Asset，`teaching` 加载 TeachingUnit。每层有清晰数据边界，避免把所有东西塞进一个巨大课程对象。

**一期只留字段不实现**：`prerequisite_scenes`、`sub_scene_decomposition`、`parallel_scene_analogies`、`component_tags`、`dialect_variant`、`next_scene_candidates`。一期的 Scene / TeachingUnit / Asset 可以是静态 JSON。

## 3. 前端架构（PWA）

### 3.1 音频采集与播放

- **采集**：Web Audio API / AudioWorklet 做低延迟麦克风采集，WebRTC 承载音频帧直连语音提供商。
- **VAD**：客户端只做「这一段有没有人声」。**判停由 Bridge 查表决定**，不调模型：
  1. VAD 报静音后，先看最后一段转写是否以延迟话语收尾（「等一下」「我看看」「嗯……」「那个」等，首版 5–8 个词，按真实会话补充）；
  2. 再看当前阶段期待的是跟读、指认还是确认——指认和确认本就允许更长的停顿；
  3. 两项都没命中才提交这一轮，命中则继续等（上限见 13.3 的 15 秒）。
  判定是确定性的：同样的输入必然得到同样的结果，因此可以在单元层穷举。
- **播放**：流式 TTS 音频收到第一段即播，不等整句合成完。
- **打断（barge-in）**：人声连续超过约 300ms 才停 TTS（滤掉咳嗽与环境声），停了之后 300ms 内不重新播放，避免抖动。门槛判的是人声的**连续性**，与判停用的静音阈值不是同一个参数。停掉之后，未念完的脚本**不重念**——用户这句话会走正常判停与处理流程，Agent 基于新状态生成回应，重念会把同一件事说两遍。

### 3.2 流式事件处理

复用 SSE 客户端能力（半包拼接、断线重连、消息去重），事件类型扩展为 Agent 分层事件：

```typescript
type AgentEvent =
  | { type: 'thinking'; payload: { text?: string } }
  | { type: 'tool_call'; payload: { tool: string; status: 'start' | 'end' } }
  | { type: 'tool_result'; payload: { tool: string; summary: string } }
  | { type: 'content'; payload: { text?: string; audioChunk?: ArrayBuffer } }
  | { type: 'status'; payload: { stage: string; message: string } }
  | { type: 'done'; payload: { summary: string; litWords: string[] } };   // 一期不返回“下次去哪”选项
```

前端根据事件类型切换 UI：`tool_call` 时显示“正在找图片”的语音+视觉提示；`content` 时流式渲染文本和播放 TTS。

### 3.3 视觉渲染

TeachingUnit 的 `visual_asset_refs` 决定渲染什么。四个阶段渐进落地（`scene_priming` 是铺垫，不教字；后三个阶段逐级减少提示）：
- `scene_priming`：纯图片+语音，建立场景认知，不教字。
- `icon_guided`：图标+文字+语音同时高亮。
- `text_priority`：图标弱化、文字放大；拼音作为可选小字辅助。
- `real_interface`：渲染 `ui_screenshot` 模拟真实界面，检验迁移。

### 3.4 类型安全

LearnerState 与 Agent 事件协议用 **TypeScript 可辨识联合**定义，保证 UI 不进入非法状态。一期**只有这一套会话状态机**（第 6 节说明约束规则，不再另定义状态类型）：

```typescript
type SessionUIState =
  | { stage: 'idle'; scenes: SceneCard[] }                 // 场景选择；一期只有“打电话”一张卡
  | { stage: 'scene_priming'; assets: AssetRef[] }         // 不设入场评估，选完场景直接进入
  | { stage: 'teaching'; unit: TeachingUnit; hintLevel: number;
      modality: 'image' | 'voice' | 'both' }               // unit.stage ∈ icon_guided / text_priority / real_interface
  | { stage: 'practice'; expected: ExpectedResponse; lastTranscription?: string }
  | { stage: 'review'; lit: WordId[]; struggling: WordId[] } // 一期是“点亮”，不是“掌握”
  | { stage: 'summary'; litCards: AssetRef[] };            // 一期不做“下次去哪”
```

编译期排除“在 `practice` 状态却收不到 STT 回传”这类非法分支。

## 4. 服务端架构（Bridge）

### 4.1 Agent 编排

运行 `thinking → tool_call → tool_result → content` 循环，**手写显式状态机，不引 LangGraph 等图编排框架**（一期只有一个场景、流程线性，图的能力用不上，反而多一层不可测的黑盒）。

权责边界：

| 谁 | 负责 | 不负责 |
|---|---|---|
| 纯函数（`packages/shared`） | 阶段迁移、能力验证判定、点亮 / 挣扎判定、说法命中分档 | 生成任何文字 |
| LLM | 按当前阶段与 TeachingUnit 的 `agent_script` 生成对白；从用户的话里识别「这是跟读 / 这是指认 / 这是拒绝」 | 决定进哪个阶段、判定学没学会 |
| 工具层 | 检索素材、写证据、推进阶段；三个工具，schema 锁死 | 被 LLM 任意调用 |

迁移条件是查表，不是推理——同一输入必然得到同一结果，因此整套教学节奏可以在单元层穷举验证。

### 4.2 工具层

`tool_call` 走 MCP 工具层。一期注册 3 个工具：

| 工具 | 输入 | 输出 |
|---|---|---|
| `search_scene_assets` | `scene_id, stage, target_word` | 排序后的 Asset 列表（一期按字段结构化查询，不做向量检索） |
| `record_mastery_evidence` | `learner_id, evidence` | 更新后的 LearnerState 摘要 |
| `advance_stage` | `learner_id, scene_id` | 新 stage + 下一 TeachingUnit |

每个工具输入输出用 TypeScript schema 严格约束，**Agent 不能调用未注册工具**。`get_next_scene_candidates`、`lookup_word` 见 [phase-2.md](phase-2.md)。

### 4.3 状态持久化

LearnerState 和会话历史存 PostgreSQL。Bridge 签发短时令牌给前端连接语音提供商，**模型 API 密钥不下发客户端**。

### 4.4 Token 成本控制

对话历史裁剪、LearnerState 摘要、按需加载 Scene 上下文——在 Bridge 层执行，不把全量历史塞进每次 LLM 调用。

单次会话较短，一期只做简单的历史裁剪，不做结构化压缩（见 [phase-2.md](phase-2.md) 上下文压缩）。

### 4.5 匿名身份与限流

- 前端首次打开生成 `learner_id`，之后每次请求携带；Bridge 不校验身份，只把它当作数据分区键。
- 限流在 Bridge 层执行：按 `learner_id` 和 IP 限制会话数与并发，按会话限制时长与轮次；超限时用语音友好提示，不出现报错页面。
- 语音提供商的短时令牌只在会话开始时签发，绑定 `learner_id` 与会话，过期即失效。

## 5. 语音管道

**选级联（STT → LLM → TTS）而非端到端 S2S**，因为 ASR 准确率、教学决策、TTS 音色需分别可观测可替换。

**流式压缩延迟**：ASR 持续转写 → LLM 收到足够词即开始生成 → TTS 按句流式合成 → 前端收到第一段音频即播放。

**脚本化话术预合成**：`agent_script` 在内容阶段就已固定，其中大量话术（「很好」「再听一遍」「看左下角绿色的按钮」）不依赖用户输入。这些音频在内容构建时用选定 TTS **批量预合成并缓存**，会话中直接播放，只有真正需要即兴的对话轮才走 LLM + 实时 TTS。这是把首字延迟压到 700ms 以内的主要手段——级联管道逐段累加本身就吃掉了 700–1100ms。

**目标**：学习者说完到 Agent 开始回应 **500–700ms** 以内。音频在 PWA 与语音提供商间直连 WebRTC 降延迟，Bridge 只签发令牌和接收工具事件。

### 5.1 适配层与可替换实现

语音三块（STT / TTS / LLM）各定义一个窄接口，同一接口下有两个实现：

| 实现 | 用在哪 | 行为 |
|---|---|---|
| 真实实现 | e2e:bot、手动走查、云端部署 | 调服务商 API，含真实的置信度与延迟 |
| 本地桩 | 单元测试、story 交互测试、服务层与路由契约测试 | 喂固定音频、返回固定的转写与置信度，不走外网、不花钱 |

**分工的边界：逻辑用桩跑，识别效果用真机测。** 三档兜底的分支走向、轮次判停的状态迁移，在桩上验证；首字延迟、识别率必须在真实链路上测。

**STT 三档兜底**（共享纯函数 `bandFromUtterance`，规则见 13.2，不看置信度）：

```typescript
type STTHandling =
  | { level: 'high'; action: 'proceed' }
  | { level: 'medium'; action: 'confirm_repeat'; question: string }
  | { level: 'low'; action: 'fallback_options'; options: string[] };
```

## 6. 类型系统约束

教学状态机即 3.4 的 `SessionUIState`（一期不设 `assessing` 入场评估状态）。编译期保证：只有 `scene_priming` / `teaching` 状态才能渲染教学素材组件，只有 `practice` 状态才能接收 STT 回传。**“一个不识字的成年人不能被丢进一个非法的 UI 状态”变成编译期约束。**

## 7. 性能与延迟目标

| 指标 | 目标 | 测量方式 |
|---|---|---|
| 首字延迟（判停提交 → 扬声器播出第一个音节） | ≤700ms | 前端 AudioContext 时间戳埋点。只算「用户真的听见了」，不算收到文本或收到音频包 |
| TTS 首段音频延迟 | ≤300ms | 前端 AudioContext 时间戳 |
| SSE 断线重连恢复 | ≤2s | 事件 ID 断点续传验证 |
| 长会话（50+轮）交互流畅度 | 无主线程阻塞 >50ms | Performance 面板 |

## 8. 质量保障与评估

**一期埋点**：会话完成率、fallback 触发次数与梯级分布（第一部分第 7 节）。`record_mastery_evidence` 一期照常写入，为后续的掌握度和迁移指标积累数据。

Agent 能力评测见第 12 节。

## 9. 部署与运维

- **前端与 Bridge 同源**：沿用模板做法，Bridge（Node.js + Hono）同时托管 PWA 静态资源与 `/api/*`，前后端无需 CORS。

### 9.1 云端部署后置的影响

一期开发阶段只在本机 Docker 上验证，因此**第 3 节「目标用户在无人协助下走完全程」无法在开发阶段验证**。这带来三条约束：

- 开发阶段的验收标准改为：用 e2e:bot 在本机真实栈上（真实浏览器 + 真实 PostgreSQL + 真实语音提供商）逐条走通；真实用户验收推迟到云端部署之后。
- 第 7 节的一期指标（会话完成率、fallback 分布、首字延迟）在开发阶段只能取到本机样本，**不能作为上线结论**，云端部署后再采一次。
- 语音提供商、证书与域名、限流阈值这些线上参数，在开发阶段先用估算值跑通（见第 13 节），部署时再校准。

云端部署需要单独定：平台、域名与 HTTPS、PostgreSQL 实例、语音服务密钥的存放方式。这些不在本期开发范围内。
- **运行环境：开发阶段只跑本机 Docker。** Bridge（Node.js）与 PostgreSQL 都用本机 `docker compose` 运行，不使用云托管平台。**云端部署后置**，平台与时机待定，见 9.1。
  - Bridge 容器：构建镜像时打版本 tag（如 git short sha），回滚 = 切回上一个 tag 重启容器。
  - PostgreSQL 容器：数据放在命名 volume，不随容器删除；升级容器前先 `pg_dump` 备份。
- **数据库只保留一个 production 库。** 不设 staging 库。本地开发与自动化测试（服务层、路由契约、e2e）使用**一次性测试库**：测试启动时临时建库、跑完即删，它不是一个环境，也从不连 production 库。
- **不设 stage 环境。** 本地测试（含 `pnpm test:all` 与 e2e:bot，跑在一次性测试库上）通过后直接发布 production，人工验收也在 production 上进行。代价：上线前没有预演环节，所以发布前必须备份 production 库，发布后按 `/api/health` 版本号核实；验收不通过就切回上一个镜像 tag，涉及 migration 时用发布前的备份恢复。
- **发布与回滚**：替代模板的 wrangler 流程，需提供 `deploy / logs / versions / rollback` 四类脚本，以及 `/api/health` 返回当前版本号（见 1.1）。
- **语音提供商**：STT/TTS/LLM 通过统一适配层接入，密钥仅在 Bridge；支持多提供商切换（类型安全的 LLM 适配层）。
- **监控**：首字延迟、STT 置信度分布、工具调用失败率、会话完成率、限流触发次数。

## 10. 技术风险与兜底

| 风险 | 影响 | 兜底 |
|---|---|---|
| STT 识别错误 | 用户挫败流失 | 三档兜底 + 选项式识别 + 图片指认 |
| 首字延迟超标 | 对话“呼吸感”断裂 | 音频 WebRTC 直连 + TTS 按句流式 + 前端首段即播 |
| 网络不稳定 | 会话中断 | SSE 断线重连 + event ID 去重 |
| LLM 偏离教学脚本 | 状态机失控 | 迁移条件显式编码，不让 LLM 自由发挥；工具层 schema 严格约束 |
| 公开链接被滥用 | Token 与语音成本失控 | Bridge 层按 `learner_id`、IP、会话限流（4.5） |
| 数据生产成本高 | 项目进度拖慢 | 先做 1 个 Scene 跑通全链路，模板化后再规模化 |

## 11. 记忆系统（一期子集）

记忆系统分五层，完整设计见 [phase-2.md](phase-2.md)。一期只用前三层，且 L1、L2 只写不读：

| 层 | 名称 | 一期做什么 | 存储 |
|---|---|---|---|
| L0 | 会话内记忆 | 当前对话轮次、当前 TeachingUnit 状态；会话内维持对话连贯 | 前端状态 + Bridge 内存 |
| L1 | 学习者状态 | 写入 `evidence`、`scene_progress`、`struggling_words`；**不写** `mastered_words` | PostgreSQL |
| L2 | 学习轨迹 | 会话结束写一条 `SessionSummary`；一期不读取 | PostgreSQL（append-only 表） |
| L3 | 策略记忆 | 不做 | — |
| L4 | 语义记忆 | 不做，`search_scene_assets` 走结构化查询 | — |

L0 和 L1 是 LearnerState 的拆分：L0 是“这次会话里发生了什么”，L1 是“这个人现在处于什么状态”。分开的原因是——L0 可以很重（完整对话历史），但只在会话内有效；L1 必须很轻（结构化字段），因为 Agent 每次 thinking 都要读它。

### 11.1 写入 L1

每次 practice 收到 STT 回传后，`record_mastery_evidence` 写入一条带 `session_id` 的 `MasteryEvidence`。挣扎判定在会话内即可生效：

```typescript
// 挣扎判定：一次 fallback 不够，要连续
function shouldMarkStruggling(evidence: MasteryEvidence[]): boolean {
  return evidence.filter(e => e.had_fallback).length >= 2;
}
```

掌握判定 `shouldMarkMastered` 要求跨会话，一期不执行，见 [phase-2.md](phase-2.md)。

### 11.2 写入 L2

**写入 L2（会话摘要）**——会话结束时自动生成：

```typescript
interface SessionSummary {
  session_id: string;
  date: number;
  scenes_visited: string[];
  words_mastered: string[];
  words_struggling: string[];
  fallback_triggers: number;
  user_initiated_choices: string[];
  emotional_signal?: 'frustrated' | 'neutral' | 'engaged';
}
```

`emotional_signal` 不是情感识别，而是行为推断：连续触发 fallback、会话时长骤短、多次沉默超时 → `frustrated`；主动选择下一步、跟读响应快 → `engaged`。这影响下一次会话的开场策略。

一期写入时 `words_mastered` 恒为空数组，`user_initiated_choices` 只记录会话内的主动选择。

### 11.3 不存原始音频

STT 转写和判定结果写入 L0/L1，音频本身不落盘。

## 12. Agent 能力评测

### 12.1 评测的三层结构

Agent 评测不能只看最终回答是否正确。一期的 Agent 有三个工具，一次教学会话可能是多轮工具调用的序列。评测必须同时覆盖三层：

| 层 | 问题 | LifeWords 的对应 |
|---|---|---|
| 最终结果 | 学习者是否在能力验证条件下完成了识别/操作 | 一次 TeachingUnit 的 `mastery_criteria` 是否被满足 |
| 轨迹 | 工具调用序列是否合理，是否有循环、冗余或错误的 stage 迁移 | thinking → tool_call → tool_result → content 的步骤是否匹配教学逻辑 |
| 单轮 | 每一轮 Agent 输出是否安全、是否忠于教学脚本、是否保护了用户自尊 | `fallback_prompt` 的语气、没听懂时的响应是否合适 |

微软的 Agent evaluators 明确区分 System evaluation（端到端结果）和 Process evaluation（逐步执行质量），LifeWords 的评测体系必须同时做这两层。

### 12.2 核心指标：用 pass^k 替代 pass@1

对 LifeWords 这个场景，一次成功不等于可靠。一个 Agent 可能在理想输入下完成一次教学闭环，但学习者说“我看看”时被过早打断、没听懂时进入了错误的 fallback——这些失败在单次 pass@1 里可能被平均掉。

因此，主指标使用 **pass^k**（k 次独立尝试全部成功的概率），而不是 pass@1。语音 Agent 的评测研究显示，即使最强的系统，pass@k 与 pass^k 之间的差距中位数可达 0.44；一个 pass@1 70% 的 Agent，pass^4 可能只有 12%。对容错为零的成年文盲用户，可靠性指标比峰值性能更有意义。

LifeWords 的评测集至少对每个场景运行 k=5 次独立会话，pass^k 作为上线门槛。**开发阶段语音走桩，pass^k 必然恒为 1，没有判别力**，因此本期只跑轨迹断言（见第 12.3 节），pass^k 在真实语音链路接入后补做。

### 12.3 轨迹评测：工具调用的“效果”而非“路径”

工具调用评测不能只检查“是否调用了 `search_scene_assets`”，而要检查调用产生的效果是否导向了正确的教学状态迁移。DynamicMCPBench 的思路值得直接借用：不评分最终答案，也不评分固定的“标准工具序列”，而是把成功轨迹蒸馏成路径无关的效果检查点。

LifeWords 的轨迹检查点示例：

- `advance_stage` 是否只在 `mastery_criteria` 满足后触发；
- `record_mastery_evidence` 写入的 evidence 是否与 practice 阶段收到的 STT 回传一致；
- 在一次 thinking 中，是否出现了对同一个工具的重复调用且参数未变化（循环信号）。

### 12.4 单轮安全与体验评测

单轮评测捕获的是那些不影响最终结果、但会直接导致用户流失的问题：

- **教学脚本忠实度**：Agent 的 content 是否偏离了 `agent_script`，是否用了儿童化或居高临下的语气；
- **没听懂时的响应合规性**：转写未命中预期说法或为空时，是否触发了 `confirm_repeat` 或 `fallback_options`；
- **打断与轮次判断**：用户说“等一下”“我看看”时，是否被过早打断；
- **隐私边界**：content 中是否泄露了系统信息（工具名、LearnerState 字段名、内部错误码）。

### 12.5 评测集构建

LifeWords 的用户群体特殊，早期不可能有大规模真实会话数据。评测集从 Scene/TeachingUnit 的结构化定义中生成：

- **正常路径**：每个 TeachingUnit 的 `expected_response` 类型对应一条期望轨迹；
- **扰动路径**：每个 `fallback_prompt` 的梯级对应一条期望轨迹；
- **对抗路径**：Prompt injection 尝试、STT 返回空字符串或乱码、用户连续沉默超时；

每个场景至少 15–20 条评测用例，覆盖正常、扰动、对抗三类。一期只覆盖“打电话”一个 Scene；其他 Scene 和不熟悉场景路径的评测见 [phase-2.md](phase-2.md)。

## 13. 初始参数（估算值，试点后调整）

以下数值是上线前的初始估算，目的是让开发和评测有一个确定的起点。试点拿到真实数据后再调，调整时同步更新本表。

### 13.1 限流（Bridge 层，见 4.5）

| 维度 | 初始值 | 估算依据 |
|---|---|---|
| 单 `learner_id` 并发会话 | 1 | 一个人同一时间只会学一个场景 |
| 单 `learner_id` 每日会话数 | 5 | 一期只有一个场景，正常学习者一天 1–2 次，留出重试余量 |
| 单 IP 并发会话 | 5 | 识字班、社区中心、家庭可能共用一个出口 IP |
| 单 IP 每日会话数 | 30 | 同上，按一个小班的规模估算 |
| 单次会话时长上限 | 20 分钟 | 10–15 个字走完全部阶段约 10–15 分钟，再留余量 |
| 单次会话轮次上限 | 100 个用户轮次 | 平均每字 5–6 轮（含 fallback），15 个字约 90 轮 |

**到点不硬切**：20 分钟到点时，若正在某一组中间，把当前教学单元走完（最多再给 2 分钟）再进会话总结；未学完的组不留下任何「未完成」的暗示。用户主动说「不学了」「累了」时立刻进总结，不劝留——一期没有「下次继续」可以承诺，更不能让人带着失败感离开。

**点亮按逐字证据算**，不挂在组上：到点收尾时，当前单元若已通过能力验证，那个字照样点亮，不管整组学没学完。

超限时按 4.5 的要求用语音友好提示，例如“今天学得够多了，明天再来”，不出现报错页面。

### 13.2 STT 说法命中分档（见第 5 节）

| 档位 | 条件 | 动作 |
|---|---|---|
| high | 整句命中当前环节的预期说法 | `proceed` |
| medium | 有转写，第一次没命中；或命中的说法存在正反相对的另一个预期说法（如「认识 / 不认识」，丢一个「不」字就反了） | `confirm_repeat`：确认式复述，学习者答「不是」不算一次作答 |
| low | 转写为空或只有语气词；或连续第二次没命中 | `fallback_options`：直接到兜底第 2 级，已在第 3 级的不退回 |

「整句命中」指去掉标点、空白和语气词后完全相等，不做包含匹配和模糊匹配。确认只确认「说的是什么」，不能把没命中的话变成答对。

**不用置信度分档。** 2026-11-30 用阿里云 ISI 实测合成语音（含人为劣化）：听对 12 条 0.828–0.877，听错 8 条 0.793–0.859，两者重叠，没有能分开它们的阈值。置信度只写埋点；换服务商不需要重新标定。场景选择、熟悉度探测和语音命令沿用各自的词表，不走这张表。

### 13.3 轮次与沉默

| 参数 | 初始值 | 说明 |
|---|---|---|
| 判停静音时长 | 1.2 秒 | VAD 检测到静音后，Bridge 结合语义判断这一轮是否说完 |
| “等一下 / 我看看”类延迟话语后的等待 | 15 秒 | 这段时间内不主动开口 |
| 沉默超时，第一次提示 | 8 秒 | 用语音轻提示，比如“不着急，看到了就告诉我” |
| 沉默超时，降一级 fallback | 再沉默 8 秒 | 进入下一级 `fallback_prompt` |
| 连续沉默超时计入 `frustrated` | 3 次 | 用于 `SessionSummary.emotional_signal` |

### 13.4 一期出口与点亮判定

| 判定 | 初始规则 |
|---|---|
| 能力验证（TeachingUnit 出口） | 在 `text_priority`（或其后阶段）**听音选形**：Agent 念一个字，用户在 3–4 个候选中选出目标字，干扰项为形近字或同音字。连续 2 次选对，且最后一次没有触发 fallback |
| 字被“点亮” | 同上，至少有一次无 fallback 的正确选择，且响应时延 < 5000ms |
| 跟读 | 只在 `icon_guided` 阶段使用，用于建立「声音 ↔ 形状 ↔ 意思」的联结，**不产出判定** |

**兜底梯级随之重写**：既然能力验证本身就是「听音选形」，原来的第二级「选项式识别」就与验证重复了。三级改为单调递减的真实减负，每一级都记录进证据（`had_fallback` + 级数）：

| 级 | 做法 | 减掉了什么难度 |
|---|---|---|
| 1 | 慢速重念一遍，把目标字所在那一行放大 | 语音听不清 |
| 2 | 选项从 4 个减到 2 个，高亮目标字所在位置 | 选项太多、字形太像 |
| 3 | 把图标加回来，退回 `icon_guided` 的呈现方式 | 纯字形认不出来 |

**梯级只在同一个字上退，不连着退到下一个字**：第 3 级仍过不去就标记为挣扎字，继续下一个字，不能因为一个字卡死整组。

**为什么验证用听音选形而不是跟读**：单音节的中文 STT 不可靠，同音字（接/街/揭、电/店/垫、时/十/实）根本分不开；而且图标提示下用户完全可能靠图标猜到该念什么，念对了却没看字。听音选形不受同音字干扰，干扰项用形近字（「接」旁放「按」「拉」）或同音字，靠猜是猜不出来的。
| 挣扎（`struggling_words`） | 沿用 11.1：同一字 fallback ≥ 2 次 |

点亮的时延门槛（5s）比 phase-2 掌握判定的门槛（3s）宽，原因是一期只看单次会话，而且目标用户第一次接触这些界面。

## 14. 开放问题

| 问题 | 现状 | 阻塞什么 | 何时定 |
|---|---|---|---|
| 语音服务商（STT / TTS） | 已定：阿里云 ISI，走 Bridge 代理。一句话识别与合成已实现，脚本台词由前端经 `/api/speech` 播放 ISI 音色 | e2e:bot 走真语音 | — |
| LLM 提供商 | 已定：DeepSeek（OpenAI 兼容接口，JSON 输出）。适配器已实现，配 `DEEPSEEK_API_KEY` 启用；即兴对话轮何时触发尚未定，流程里还没有调用点 | 即兴对话轮、Agent 编排的 content 质量 | 即兴轮单独走 grilling + spec |
| 云端部署平台 | 未定。开发阶段只跑本机 Docker | 真实用户验收、线上指标 | 开发完成后 |
| `ui_screenshot` 素材来源 | 未定：真实手机截屏，还是照着真实界面做模拟图 | `real_interface` 阶段的素材生产 | 设计阶段 |

**默认仍走本地桩**，`VOICE_ADAPTER=real` 才调用 ISI。浏览器把录音转成 16k 单声道 WAV 再上传；适配器拒收其他格式，因为 ISI 对解不开的音频返回「成功 + 空文本」，和没人说话分不开。一句话识别不返回置信度，此时不写置信度埋点。
