> **已拆分，不再维护。** 当前文档见 [../README.md](../README.md)。本文件仅作拆分前的原稿留档。

# 生活字（LifeWords）项目文档

> 面向成年文盲的语音优先识字 PWA  
> 一句话定义：字不在课本里，在生活里；不靠眼睛查，靠耳朵和场景遇。

---

# 第一期（MVP）范围

**目标：能学一次。** 一个新用户扫码打开链接，不需要任何人帮忙，就能完整学完一次“打电话”场景：听语音引导 → 按 TeachingUnit 逐级推进 → 跟读/指认练习 → 听不清时有兜底 → 会话结束看到今天点亮的字卡。

“回来接着学”不属于第一期：跨会话的复习、掌握判定、开场回顾都放到后续期次。

## 一期验收标准

- 目标用户在无人协助下，从扫码到看到点亮卡片，完整走完一次会话；
- 全程不出现“系统听不懂我”的死胡同：STT 低置信时一定落到选项式识别或图片指认；
- 首字延迟 ≤700ms；用户说“等一下”“我看看”时不被打断；
- 会话结束时 `MasteryEvidence` 和 `SessionSummary` 已写入，供后续期次使用。

> **“点亮”≠“掌握”**：掌握判定要求跨会话（技术文档 11.2），一期只有一次会话，因此一期的“点亮”含义是“本次会话中通过了能力验证”，不写入 `mastered_words`。

## 需求拆分：PRD

| 模块 | 一期做 | 一期不做（后续） |
|---|---|---|
| 场景 | 只有“打电话”1 个 Scene，`target_words` 10–15 个 | 5–8 个 Scene、子场景拆分、平行场景类比 |
| 入口 | 扫码/链接直接进入，匿名 `learner_id` 存本地，无注册登录 | 账号体系、多设备同步 |
| 教学 | TeachingUnit 按 stage 推进，出口为能力验证（F03） | 部件意识教学（F07） |
| 语音 | 流式 STT→LLM→TTS、打断与轮次判断（F01）、置信度三档兜底（F05） | 方言变体（F11） |
| 会话闭合 | 点亮字卡 + 语音成果确认（F04） | 语音选择“下次去哪”（只有一个场景，无可选项） |
| 复习 | — | 同场景变体复现、跨场景迁移（F06）、SRS 调度 |
| 其他功能 | — | 问字工具（F08）、场景不熟悉降级路径（F09）、离线兜底（F10） |
| 指标 | 会话完成率、fallback 触发次数、首字延迟 | 间隔 3/7 天掌握度、跨场景迁移率、周活跃 |

## 需求拆分：技术文档

| 章节 | 一期做 | 一期不做（后续） |
|---|---|---|
| 2 数据模型 | Scene / TeachingUnit / Asset 人工定义，静态 JSON 即可 | `prerequisite_scenes`、`sub_scene_decomposition`、`parallel_scene_analogies` 只留字段不实现 |
| 3 前端 | 音频采集播放、SSE 事件处理、视觉渲染、类型安全 | 3.5 离线兜底 |
| 4.2 工具层 | `search_scene_assets`（按 `scene_id + stage` 结构化查询）、`advance_stage`、`record_mastery_evidence` | `get_next_scene_candidates`、`lookup_word` |
| 4.3 持久化 | SQLite | Postgres |
| 5 语音管道 | 全部 | — |
| 7 性能目标 | 首字延迟、TTS 首段、SSE 重连 | 离线首屏 |
| 11 记忆系统 | L0 会话内记忆；L1 只写 evidence 和 `struggling_words`；L2 会话结束写 `SessionSummary`（只写不读） | L1 掌握判定、L2 开场回顾、L3 策略记忆、L4 向量检索、11.4 衰减与压缩、11.5 SRS |
| 12 上下文压缩 | 只用 4.4 的简单历史裁剪（单次会话短，不会触及阈值） | 55% 早触发 + 结构化快照 |
| 13 评测 | “打电话”Scene 15–20 条用例，覆盖正常/扰动/对抗路径，pass^k（k=5）作为上线门槛 | 其他 Scene 的评测集、不熟悉场景路径 |

---

# 文档一：需求文档（PRD）

## 1. 项目概述

**项目名称**：生活字（LifeWords）

**核心判断**：目标用户没有文字兜底，传统文本驱动界面从根上不可用。架构必须是语音流式交互 + 视觉冗余 + Agent 教学状态机。形态选 PWA，不做原生 App——目标用户没有“去应用商店搜索安装”的认知路径，入口必须是扫码/点链接即用。

## 2. 目标用户与核心问题

**用户画像**：
- 成年文盲，能听懂普通话但未必说得标准；
- 视觉识字能力（读图）和记忆力往往很强；
- 自尊心脆弱，对失败高度敏感，容易自我贬低；
- 数字入口只有浏览器和扫码，没有“安装 App”的认知路径。

**核心问题**：
- 传统识字 App 以文本和拼音为起点，对他们是双层抽象，第一周就劝退。
- 他们日常生活中最频繁的挫败不是“看不懂书”，而是“连手机都不会用”——不会扫码、不敢点不认识的按钮。
- 一次挫败的体验就可能意味着永久流失，容错空间为零。

## 3. 产品定位与形态

| 决策项 | 结论 | 理由 |
|---|---|---|
| 形态 | PWA（React/Next.js 构建，可添加到主屏幕） | 零安装门槛；复用全部 Web 技术积累；Service Worker 做离线兜底 |
| 输入输出 | 语音优先，视觉冗余 | 用户不能读，语音是唯一无门槛通道；图片和文字是语音的冗余强化 |
| 入口场景 | 手机操作作为第一入口 | 直接回应“连手机都不会用”的羞耻感，即时反馈最强 |
| 核心原则 | 操作是外壳，识字是内核 | 每个操作步骤绑定文字识别目标，避免用户变成“图标操作员” |

## 4. 核心教学决策

| 决策 | 结论 | 兜底设计 |
|---|---|---|
| 方言 | 不走方言，TTS 全普通话 | STT 做置信度三档兜底：高置信正常推进、中置信确认式复述、低置信回退到选项式识别/图片指认，绝不让用户卡在“系统听不懂我” |
| 拼音 | 不教拼音 | 拼音仅作为 `text_priority` 阶段可选视觉辅助字段，不构成学习任务 |
| 字典 | 不做“查”，做“问” | 把“问字”做成 Agent 语音工具调用，走 RAG 返回图片+例句+跟读，而非词条定义 |
| 识字扩展 | 三条机制替代拼音 | ①场景迁移：同一字跨 Scene 复现，完成去情境化；②部件意识：教“字可以拆”，用形旁做意义线索；③高频覆盖：教学容量押最高频 300 字，让真实环境自然复现 |
| 不熟悉场景 | 降级路径而非换场景 | Agent 在 `thinking` 阶段做两级探测（经验/角色）；不熟悉则拆子场景 → 平行场景类比 → 退回 `scene_priming`（只建场景认知，不教字） |

## 5. 学习形式与复习机制

**用户层只有场景卡片，没有课程列表。** 用户看到的是“今天去哪”，不是“今天上第三课”。一个不识字的成年人没有“课程表”概念，但“今天去菜市场”是 ta 立刻能理解的。

**课是场景内部的节拍**：一个 Scene 含多个 TeachingUnit，按 `scene_priming → icon_guided → text_priority → real_interface` 推进；每“课”出口条件是**能力验证**（在弱化提示后完成识别），不是内容量或时间。节奏由能力信号驱动，不由预设课时驱动。

**复习不做独立模块**，藏在场景复现里：
- **同场景变体复现**：第二次进入同一场景换一批 TeachingUnit，新内容携带旧字。
- **跨场景迁移复现**：进入新场景时，Agent 从 LearnerState 找出其他场景学过的相关字，主动做迁移。
- **SRS 调度影响 `next_scene_candidates` 排序**：即将遗忘的字所在场景排序上升。用户感知到的只是“Agent 今天建议我去坐公交”。

**每次会话有闭合感**：结束展示今天点亮的实物卡片 + 语音成果确认 + 语音选择“下次去哪”。

## 6. 教学有效性与动力设计

**有效性三指标交叉定位**：

| 指标层 | 具体信号 | 问题定位 |
|---|---|---|
| 掌握度 | 间隔 3/7 天同一场景识别正确率 | 掌握涨但迁移不涨 → 教学绑定了太具体的场景 |
| 迁移 | 换新场景同批字识别率 | 迁移涨但周活跃跌 → 动力设计出了问题 |
| 动力持续性 | 周活跃天数、会话完成率、自主选择比例 | 两者都涨但完成率低 → 单次认知负荷过高 |

**动力设计压进状态机**：`teaching` 状态唯一合法出口是完成可语音验证的真实任务；`review` 后的下一步由学习者语音发起，Agent 不替 ta 决定；激励语言成人化（“市场生存包”而非卡通徽章）。

## 7. 数据生产策略

| 数据层 | 生产方式 | 质量约束 |
|---|---|---|
| Scene / TeachingUnit | 人工定义骨架 | 教学法决策，决定 Agent 行为边界，AI 生成偏离则状态机失去意义 |
| Asset（图片/发音/截图） | AI 批量生成草稿 + 人工抽检 | 抽检文化适配性；普通话 TTS 抽检即可；界面截图直接截取真实手机界面 |
| LearnerState | 运行时自动写入 | 写入规则（掌握/挣扎判定）写进 Bridge 工具层，无需人工数据 |

**最小可行版本**：先做“打电话”一个 Scene，跑通“人工定义骨架 → AI 生成素材草稿 → 人工抽检 → 前端渲染 → Agent 状态迁移 → LearnerState 自动写入”全链路。规模化控制在 5–8 个 Scene：手机操作（打电话、发微信）、生活场景（买菜、坐车、看病挂号）、复习/自由练习场景。每个 Scene 的 `target_words` 控制在 10–15 个。

## 8. 功能需求清单

| 编号 | 功能 | 优先级 | 期次 | 验收标准 |
|---|---|---|---|---|
| F01 | 语音对话（STT→LLM→TTS 流式） | P0 | 一期 | 首字延迟 ≤700ms；支持打断与轮次判断 |
| F02 | 场景卡片选择（语音+图片） | P0 | 一期（仅“打电话”一张卡） | 用户可用语音或点击选择场景 |
| F03 | TeachingUnit 三阶段推进 | P0 | 一期 | 出口条件为能力验证，非内容量 |
| F04 | 实物卡片可视化成果展示 | P0 | 一期 | 每次会话结束展示点亮卡片 |
| F05 | STT 置信度三档兜底 | P0 | 一期 | 低置信不出现“没听清”死胡同 |
| F06 | 跨场景同字迁移提示 | P1 | 后续 | Agent 能在新场景主动引用旧字 |
| F07 | 部件意识教学（字族聚合） | P1 | 后续 | 掌握 30–50 字后引入部件拆解 |
| F08 | “问字”语音工具 | P1 | 后续 | 用户语音问字，Agent 返回场景素材 |
| F09 | 场景不熟悉降级路径 | P1 | 后续 | 两级探测 + 拆子场景 + 平行类比 |
| F10 | 离线兜底（已学 Scene 静态展示） | P2 | 后续 | 断网不白屏 |
| F11 | 方言变体 | P3（暂不做） | 后续 | 预留 `dialect_variant` 字段 |

## 9. 非功能需求

- **延迟**：用户说完到 Agent 开始回应 ≤500–700ms。
- **可用性**：核心流程在低端安卓机 + 不稳定网络下可完成。
- **隐私**：语音数据不落盘持久化，仅用于当次会话 STT；模型 API 密钥不下发客户端。
- **可访问性**：所有视觉元素有语音等价物；按钮尺寸适配老年用户触控。
- **离线**：已学 Scene 的 TeachingUnit/Asset 可离线静态展示。

## 10. 里程碑

M1 + M2 即第一期 MVP（“能学一次”），范围见文档开头“第一期（MVP）范围”。

| 阶段 | 周期 | 交付物 |
|---|---|---|
| M1 骨架验证【一期】 | 第1–2周 | “打电话”Scene 全链路跑通（含 STT 兜底） |
| M2 教学闭环【一期】 | 第3–4周 | 三阶段推进 + LearnerState 写入 + 会话闭合 |
| M3 复习机制 | 第5–6周 | 跨场景迁移 + SRS 调度 + 变体复现 |
| M4 规模化 | 第7–8周 | 5–8 个 Scene + 部件意识 + 问字工具 |
| M5 打磨上线 | 第9–10周 | 离线兜底 + 性能优化 + 开源 README |

---

# 文档二：技术文档（Tech Spec）

## 1. 系统架构总览

**架构模式**：PWA + Bridge + 级联语音管道。

```text
┌─────────────────────────────────────────────────┐
│                   PWA (React/Next.js + TS)        │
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
│ 语音提供商    │ │        Bridge (Node.js + TS)   │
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
  level_1: string;   // 轻度提示（"看左下角绿色的图标"）
  level_2: string;   // 中度提示（选项式识别）
  level_3: string;   // 回退到 scene_priming 或平行场景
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
  learner_id: string;
  mastered_words: Set<string>;
  struggling_words: Set<string>;
  scene_progress: Map<string, SceneProgress>;
  next_scene_candidates: SceneCandidate[];  // 含 SRS 加权排序
  session_history: SessionSummary[];        // 最近 N 次会话摘要
}

interface SceneProgress {
  current_stage: TeachingUnit['stage'];
  last_mastery_evidence: MasteryEvidence;
}

interface MasteryEvidence {
  stage: string;
  word: string;
  response_latency_ms: number;
  had_fallback: boolean;
  timestamp: number;
}
```

**四层分离理由**：Agent 的 `thinking / tool_call / teaching / review` 在不同粒度上操作——`thinking` 只看 LearnerState 和 Scene 掌握度，`tool_call` 去 RAG 检索 Asset，`teaching` 加载 TeachingUnit。每层有清晰数据边界，避免把所有东西塞进一个巨大课程对象。

## 3. 前端架构（PWA）

### 3.1 音频采集与播放

- **采集**：Web Audio API / AudioWorklet 做低延迟麦克风采集，WebRTC 承载音频帧直连语音提供商。
- **VAD**：客户端侧做第一道“用户是否在说话”判断，但**轮次判断交给 Bridge 结合语义和业务状态做智能判停**，避免用户说“我看看”时被过早打断。
- **播放**：流式 TTS 音频收到第一段即播，不等整句合成完。

### 3.2 流式事件处理

复用 SSE 客户端能力（半包拼接、断线重连、消息去重），事件类型扩展为 Agent 分层事件：

```typescript
type AgentEvent =
  | { type: 'thinking'; payload: { text?: string } }
  | { type: 'tool_call'; payload: { tool: string; status: 'start' | 'end' } }
  | { type: 'tool_result'; payload: { tool: string; summary: string } }
  | { type: 'content'; payload: { text?: string; audioChunk?: ArrayBuffer } }
  | { type: 'status'; payload: { stage: string; message: string } }
  | { type: 'done'; payload: { summary: string; nextOptions: string[] } };
```

前端根据事件类型切换 UI：`tool_call` 时显示“正在找图片”的语音+视觉提示；`content` 时流式渲染文本和播放 TTS。

### 3.3 视觉渲染

TeachingUnit 的 `visual_asset_refs` 决定渲染什么。三阶段渐进落地：
- `scene_priming`：纯图片+语音，建立场景认知，不教字。
- `icon_guided`：图标+文字+语音同时高亮。
- `text_priority`：图标弱化、文字放大；拼音作为可选小字辅助。
- `real_interface`：渲染 `ui_screenshot` 模拟真实界面，检验迁移。

### 3.4 类型安全

LearnerState 与 Agent 事件协议用 **TypeScript 可辨识联合**定义，保证 UI 不进入非法状态。例如：

```typescript
type SessionUIState =
  | { stage: 'idle'; scenes: SceneCard[] }
  | { stage: 'scene_priming'; assets: AssetRef[] }
  | { stage: 'teaching'; unit: TeachingUnit; hintLevel: number }
  | { stage: 'practice'; expected: ExpectedResponse; lastTranscription?: string }
  | { stage: 'review'; mastered: WordId[]; struggling: WordId[] }
  | { stage: 'summary'; litCards: AssetRef[]; nextOptions: SceneCard[] };
```

编译期排除“在 `practice` 状态却收不到 STT 回传”这类非法分支。

### 3.5 离线兜底

Service Worker 缓存已学 Scene 的 TeachingUnit 和 Asset；网络中断时静态展示“当前在学什么”，不白屏。

## 4. 服务端架构（Bridge）

### 4.1 Agent 编排

运行 `thinking → tool_call → tool_result → content` 状态机。迁移条件由教学逻辑定义，不让 LLM 自由发挥。可用 LangGraph.js 或 Vercel AI SDK，但状态机迁移条件必须显式编码。

### 4.2 RAG 检索服务

封装 Scene / TeachingUnit / Asset 的向量检索 + 结构化查询。`tool_call` 走 MCP 工具层：

| 工具 | 输入 | 输出 |
|---|---|---|
| `search_scene_assets` | `scene_id, stage, target_word` | 排序后的 Asset 列表 |
| `record_mastery_evidence` | `learner_id, evidence` | 更新后的 LearnerState 摘要 |
| `advance_stage` | `learner_id, scene_id` | 新 stage + 下一 TeachingUnit |
| `get_next_scene_candidates` | `learner_id` | 含 SRS 加权的 Scene 候选列表 |
| `lookup_word` | `word` | 图片+例句+跟读素材（“问字”工具） |

每个工具输入输出用 TypeScript schema 严格约束，**Agent 不能调用未注册工具**。

### 4.3 状态持久化

LearnerState 和会话历史存 SQLite（MVP）或 Postgres（规模化）。Bridge 签发短时令牌给前端连接语音提供商，**模型 API 密钥不下发客户端**。

### 4.4 Token 成本控制

对话历史裁剪、LearnerState 摘要、按需加载 Scene 上下文——在 Bridge 层执行，不把全量历史塞进每次 LLM 调用。

## 5. 语音管道

**选级联（STT → LLM → TTS）而非端到端 S2S**，因为 ASR 准确率、教学决策、TTS 音色需分别可观测可替换。

**流式压缩延迟**：ASR 持续转写 → LLM 收到足够词即开始生成 → TTS 按句流式合成 → 前端收到第一段音频即播放。

**目标**：学习者说完到 Agent 开始回应 **500–700ms** 以内。音频在 PWA 与语音提供商间直连 WebRTC 降延迟，Bridge 只签发令牌和接收工具事件。

**STT 置信度三档兜底**（Bridge 层实现）：

```typescript
type STTHandling =
  | { level: 'high'; action: 'proceed' }
  | { level: 'medium'; action: 'confirm_repeat'; question: string }
  | { level: 'low'; action: 'fallback_options'; options: string[] };
```

## 6. 类型系统约束

用 TypeScript 可辨识联合约束教学状态机：

```typescript
type LiteracySessionState =
  | { stage: 'assessing'; sampleAudio: AudioRef }
  | { stage: 'scene_priming'; assets: AssetRef[] }
  | { stage: 'teaching'; unit: TeachingUnit; modality: 'image' | 'voice' | 'both' }
  | { stage: 'practice'; expected: ExpectedResponse; lastTranscription?: string }
  | { stage: 'review'; mastered: WordId[]; struggling: WordId[] };
```

编译期保证：只有 `teaching` 状态才能渲染图片组件，只有 `practice` 状态才能接收 STT 回传。**“一个不识字的成年人不能被丢进一个非法的 UI 状态”变成编译期约束。**

## 7. 性能与延迟目标

| 指标 | 目标 | 测量方式 |
|---|---|---|
| 首字延迟（用户说完→Agent 开始回应） | ≤500–700ms | 端到端埋点 |
| TTS 首段音频延迟 | ≤300ms | 前端 AudioContext 时间戳 |
| SSE 断线重连恢复 | ≤2s | 事件 ID 断点续传验证 |
| 长会话（50+轮）交互流畅度 | 无主线程阻塞 >50ms | Performance 面板 |
| 离线首屏 | ≤1s | Service Worker 缓存命中 |

## 8. 质量保障与评估

**埋点三指标**（对应 PRD 第 6 节）：
- 掌握度：`record_mastery_evidence` 写入时记录间隔 3/7 天识别正确率。
- 迁移：跨场景同字识别正确率。
- 动力持续性：周活跃天数、会话完成率、自主选择比例。

三指标交叉定位问题层：掌握涨迁移不涨 → 场景绑定太具体；迁移涨活跃跌 → 动力设计问题；两者涨完成率低 → 单次认知负荷过高。

## 9. 部署与运维

- **前端**：Vercel / Cloudflare Pages 部署 PWA；Service Worker 版本化管理。
- **Bridge**：Node.js 服务部署在支持 WebSocket/SSE 长连接的平台；SQLite/Postgres 持久化。
- **语音提供商**：STT/TTS/LLM 通过统一适配层接入，密钥仅在 Bridge；支持多提供商切换（类型安全的 LLM 适配层）。
- **监控**：首字延迟、STT 置信度分布、工具调用失败率、会话完成率。

## 10. 技术风险与兜底

| 风险 | 影响 | 兜底 |
|---|---|---|
| STT 对口音识别率低 | 用户挫败流失 | 置信度三档兜底 + 选项式识别 + 图片指认 |
| 首字延迟超标 | 对话“呼吸感”断裂 | 音频 WebRTC 直连 + TTS 按句流式 + 前端首段即播 |
| 网络不稳定 | 会话中断 | SSE 断线重连 + event ID 去重 + Service Worker 离线兜底 |
| 用户对场景不熟悉 | 教学失去附着点 | 两级探测 + 子场景拆分 + 平行场景类比 + `scene_priming` |
| LLM 偏离教学脚本 | 状态机失控 | 迁移条件显式编码，不让 LLM 自由发挥；工具层 schema 严格约束 |
| 数据生产成本高 | 项目进度拖慢 | 先做 1 个 Scene 跑通全链路，模板化后再规模化 |

## 11. 记忆系统

### 11.1 五层结构

记忆系统同时服务两个对象：学习者要记住字，Agent 要记住学习者。设计的关键是让它们共用一套数据层，但在不同粒度上读写。

| 层 | 名称 | 内容 | 存储 | 生命周期 | 谁在用 |
|---|---|---|---|---|---|
| L0 | 会话内记忆 | 当前对话轮次、当前 TeachingUnit 状态 | 前端状态 + Bridge 内存 | 会话结束丢弃或摘要 | Agent 维持对话连贯性 |
| L1 | 学习者状态 | 掌握/挣扎的字、场景进度、最近 mastery evidence | SQLite/Postgres | 永久，持续更新 | thinking 决策的核心依据 |
| L2 | 学习轨迹 | 会话摘要、关键事件 | 事件流（append-only log） | 永久，定期压缩 | 生成“你上次学了什么”的开场、发现失败模式 |
| L3 | 策略记忆 | 用户对各教学策略的反应 | 与 L1 同库的偏好表 | 永久，平滑更新 | teaching 阶段选择 fallback 策略 |
| L4 | 语义记忆 | Scene/TeachingUnit/Asset 的向量索引 | 向量库（pgvector/Chroma） | 随内容更新 | tool_call 阶段 RAG 检索 |

L0 和 L1 是 LearnerState 的拆分：L0 是“这次会话里发生了什么”，L1 是“这个人现在处于什么状态”。分开的原因是——L0 可以很重（完整对话历史），但只在会话内有效；L1 必须很轻（结构化字段），因为 Agent 每次 thinking 都要读它。

### 11.2 写入规则

**写入 L1（掌握/挣扎判定）**——必须严格，因为容错为零：

```typescript
// 掌握判定：不是"答对一次"就算
function shouldMarkMastered(evidence: MasteryEvidence[]): boolean {
  return evidence.length >= 2
    && evidence.every(e => e.had_fallback === false)
    && evidence.every(e => e.response_latency_ms < 3000)
    && evidence.some(e => e.stage === 'text_priority' || e.stage === 'real_interface')
    && hasDifferentSessions(evidence);  // 跨会话，不是同一会话连对两次
}

// 挣扎判定：一次 fallback 不够，要连续
function shouldMarkStruggling(evidence: MasteryEvidence[]): boolean {
  return evidence.filter(e => e.had_fallback).length >= 2;
}
```

> **关键约束**：掌握判定必须跨会话。同一个会话里连续答对两次，可能是短期记忆在工作；跨会话答对，才是真的记住了。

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

**写入 L3（策略偏好）**——平滑更新：

```typescript
interface StrategyPreference {
  learner_id: string;
  strategy: 'confirm_repeat' | 'fallback_options' | 'parallel_analogy';
  attempts: number;
  successes: number;
  last_updated: number;
}
```

新策略至少尝试 3 次才参与排序，避免一次偶然成功就锁定。

### 11.3 读取规则

| Agent 阶段 | 读什么 | 用来做什么 |
|---|---|---|
| thinking | L1 + L2 最近 3 条摘要 + L3 策略偏好 | 决定今天教什么、从哪个 stage 开始、用哪种 fallback |
| tool_call | L4（RAG 检索 Asset） | 取图片、例句、界面截图 |
| teaching | L1 的 `struggling_words` + L3 的偏好 | 选择当前 unit 的 fallback 策略 |
| review | L1 的 mastery evidence 时间戳 + L2 的会话分布 | 计算 SRS 强度，影响 `next_scene_candidates` 排序 |
| 会话开场 | L2 最近一条摘要 | 生成语音开场：“上次你学会了‘买’，今天我们去坐公交” |

会话开场的读取是最容易被忽略但最重要的：用户回来时，Agent 第一句话必须让 ta 感到“系统记得我”。

### 11.4 衰减与压缩

- **L1 的 mastery evidence 随时间衰减**：超过 90 天聚合成“记忆强度”分数，原始记录归档。
- **L2 的会话摘要定期压缩**：每周生成周摘要，日摘要保留 4 周后归档，周摘要永久保留。
- **L3 的策略偏好平滑窗口**：只统计最近 20 次使用记录。
- **原始音频不存**：STT 转写和判定结果写入 L0/L1，音频本身不落盘。

### 11.5 SRS 在记忆系统里的位置

SRS 不是独立模块，它是 L1 的一个调度算法：

```typescript
function computeMemoryStrength(word: string, evidence: MasteryEvidence[]): number {
  // 基于 FSRS 类算法：最近一次成功的时间间隔、失败次数、响应延迟
  // 输出 0-1，越低表示越需要复习
}

function rankSceneCandidates(scenes: Scene[], state: LearnerState): SceneCandidate[] {
  return scenes
    .map(scene => ({
      scene,
      score: scene.target_words.reduce((sum, w) =>
        sum + (1 - computeMemoryStrength(w.word, state.evidence[w.word])), 0
      ) / scene.target_words.length
    }))
    .sort((a, b) => b.score - a.score);
}
```

用户看到的只是“Agent 今天建议我去坐公交”，ta 不知道这是 SRS 在起作用。

## 12. 上下文压缩

### 12.1 为什么这个项目需要压缩：Agent 的“推理空间”比历史空间更稀缺

上下文压缩在通用 Agent 里的目标是“让会话不溢出窗口”。但在 LifeWords 里，真正的约束不是窗口溢出，而是 Agent 的推理轮次被历史对话挤到没有足够空间。Bud ContextCompact 2.0 的实证研究指出，没有压缩时长会话的主要失败模式不是历史溢出，而是“一个推理轮次耗尽了历史留给它的空间”。对 LifeWords 而言，Agent 在 thinking 阶段需要足够的空间做教学决策——判断当前 stage、选择 fallback 策略、决定下一句说什么。如果历史消息占满了窗口，thinking 的推理质量会直接下降，表现为教学脚本漂移或 fallback 选择失当。

因此，LifeWords 的压缩目标不是“不超窗口”，而是**让 thinking 始终有足够的推理预算**。

### 12.2 压缩触发时机：早触发优于晚触发

Bud 的阈值研究发现，压缩只在触发得足够早、给推理留出空间时才产生正向收益：24K 阈值下长会话准确率提升 13.9 个百分点，而 48K 阈值下压缩在 50 个会话中只运行了 4 次，效果等同于不压缩。这意味着等到接近窗口上限才触发压缩，是错误策略。

LifeWords 的触发规则：

```typescript
const COMPACTION_TRIGGER = 0.55;  // 窗口占用达到 55% 即触发
const COMPACTION_TARGET  = 0.40;  // 压缩后目标占用
const KEEP_RECENT_TURNS = 6;      // 保留最近 6 轮完整消息
```

55% 的触发阈值远低于“接近溢出”，目的是在压缩完成后，thinking 仍有约 60% 的窗口用于推理和工具结果注入。

### 12.3 压缩策略：滑动窗口 + 结构化摘要，不做纯截断

LifeWords 采用**滑动窗口 + LLM 结构化摘要**的组合策略。理由很具体：纯截断会丢失学习者已经表现出的 `struggling_words` 和 fallback 模式，而这些信号是 thinking 判断“今天该复习什么、该退到哪个 stage”的核心依据。

压缩区的摘要不是自由文本，而是一个结构化教学状态快照：

```typescript
interface CompactedSessionSnapshot {
  words_introduced: string[];
  words_mastered_recent: string[];
  words_struggling_recent: string[];
  fallback_patterns: {
    strategy: 'confirm_repeat' | 'fallback_options' | 'parallel_analogy';
    trigger_count: number;
    subsequent_success: number;
  }[];
  last_stage_per_scene: Record<string, TeachingUnit['stage']>;
  user_initiated_choices: string[];
  frustration_signals: number;
}
```

这个快照由一次独立的 LLM 调用生成，但输出 schema 是强约束的，LLM 不能自由发挥成散文。

### 12.4 压缩的成本

压缩不是零成本的：它是一次额外的 LLM 调用，Bud 的实测中每次摘要的中位耗时是 161 秒。LifeWords 的会话通常不会长达 45 分钟，但压缩调用的 token 成本和延迟仍然需要被预算：

- **Token 成本**：每次压缩调用计入 thinking 阶段的 token 预算，在 Bridge 的 Token 成本控制里单独归因。
- **延迟**：压缩调用在会话的空闲间隙执行（比如用户切换场景卡片时），而不是阻塞在当前轮次的流式响应路径上。如果压缩来不及完成，本轮先用滑动窗口兜底，不等待摘要。

### 12.5 与记忆系统的分工：压缩不是记忆

上下文压缩处理的是 **L0 会话内记忆**的窗口管理，它不替代 L1 和 L2。压缩只影响“当前会话的对话历史如何进入下一次 LLM 调用”，不影响持久化的学习者状态。即使压缩丢失了某条原始交互的细节，L1 和 L2 中的结构化证据仍然存在。

## 13. Agent 能力评测

### 13.1 评测的三层结构

Agent 评测不能只看最终回答是否正确。这个项目的 Agent 有五个工具，一次教学会话可能是多轮工具调用的序列。评测必须同时覆盖三层：

| 层 | 问题 | LifeWords 的对应 |
|---|---|---|
| 最终结果 | 学习者是否在能力验证条件下完成了识别/操作 | 一次 TeachingUnit 的 `mastery_criteria` 是否被满足 |
| 轨迹 | 工具调用序列是否合理，是否有循环、冗余或错误的 stage 迁移 | thinking → tool_call → tool_result → content 的步骤是否匹配教学逻辑 |
| 单轮 | 每一轮 Agent 输出是否安全、是否忠于教学脚本、是否保护了用户自尊 | `fallback_prompt` 的语气、STT 低置信时的响应是否合适 |

微软的 Agent evaluators 明确区分 System evaluation（端到端结果）和 Process evaluation（逐步执行质量），LifeWords 的评测体系必须同时做这两层。

### 13.2 核心指标：用 pass^k 替代 pass@1

对 LifeWords 这个场景，一次成功不等于可靠。一个 Agent 可能在理想输入下完成一次教学闭环，但学习者说“我看看”时被过早打断、STT 低置信时进入了错误的 fallback——这些失败在单次 pass@1 里可能被平均掉。

因此，主指标使用 **pass^k**（k 次独立尝试全部成功的概率），而不是 pass@1。语音 Agent 的评测研究显示，即使最强的系统，pass@k 与 pass^k 之间的差距中位数可达 0.44；一个 pass@1 70% 的 Agent，pass^4 可能只有 12%。对容错为零的成年文盲用户，可靠性指标比峰值性能更有意义。

LifeWords 的评测集至少对每个场景运行 k=5 次独立会话，pass^k 作为上线门槛。

### 13.3 轨迹评测：工具调用的“效果”而非“路径”

工具调用评测不能只检查“是否调用了 `search_scene_assets`”，而要检查调用产生的效果是否导向了正确的教学状态迁移。DynamicMCPBench 的思路值得直接借用：不评分最终答案，也不评分固定的“标准工具序列”，而是把成功轨迹蒸馏成路径无关的效果检查点。

LifeWords 的轨迹检查点示例：

- `advance_stage` 是否只在 `mastery_criteria` 满足后触发；
- `record_mastery_evidence` 写入的 evidence 是否与 practice 阶段收到的 STT 回传一致；
- `get_next_scene_candidates` 返回的排序是否包含了 SRS 权重；
- 在一次 thinking 中，是否出现了对同一个工具的重复调用且参数未变化（循环信号）。

### 13.4 单轮安全与体验评测

单轮评测捕获的是那些不影响最终结果、但会直接导致用户流失的问题：

- **教学脚本忠实度**：Agent 的 content 是否偏离了 `agent_script`，是否用了儿童化或居高临下的语气；
- **STT 低置信响应合规性**：在 confidence 低于阈值时，是否触发了 `confirm_repeat` 或 `fallback_options`；
- **打断与轮次判断**：用户说“等一下”“我看看”时，是否被过早打断；
- **隐私边界**：content 中是否泄露了系统信息（工具名、LearnerState 字段名、内部错误码）。

### 13.5 评测集构建

LifeWords 的用户群体特殊，早期不可能有大规模真实会话数据。评测集从 Scene/TeachingUnit 的结构化定义中生成：

- **正常路径**：每个 TeachingUnit 的 `expected_response` 类型对应一条期望轨迹；
- **扰动路径**：每个 `fallback_prompt` 的梯级对应一条期望轨迹；
- **对抗路径**：Prompt injection 尝试、STT 返回空字符串或乱码、用户连续沉默超时；
- **不熟悉场景路径**：`scene_priming` 分支和 `parallel_scene_analogies` 分支各生成对应的期望行为。

每个场景至少 15–20 条评测用例，覆盖正常、扰动、对抗三类。MVP 阶段先覆盖“打电话”一个 Scene，规模化后扩展到 5–8 个 Scene。

---

## 附录：设计哲学

每一个业务减法在技术文档里都有对应的架构兜底：

- 不教拼音 → 场景迁移 + 部件意识 + 高频覆盖三条扩展机制；
- 不做字典 → “问字”语音工具走 RAG 返回场景素材；
- 不走方言 → STT 置信度三档兜底；
- 不做独立复习模块 → 场景复现 + SRS 作为 L1 的调度算法；
- 不假设用户熟悉场景 → 两级探测 + 子场景拆分 + 平行类比 + `scene_priming`；
- 不把“答对一次”当掌握 → 跨会话、无 fallback、低延迟的多条件判定；
- 不做情感识别 → 用 fallback 频次、沉默超时等行为信号推断情绪；
- 不存原始音频 → 只把转写和判定结果结构化写入记忆层；
- 不以单次成功作为上线标准 → pass^k 可靠性门槛。

**简化不是省略，是把复杂度转移到更可控的层。**