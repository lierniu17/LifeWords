# 后续期次规划：回来接着学

> 一期范围见 [phase-1-mvp.md](phase-1-mvp.md)，本文档只写一期之后新增或升级的部分；产品背景见 [overview.md](overview.md)。

# 第一部分：需求

## 1. 目标

一期解决“能学一次”，后续期次解决“回来接着学”：用户再次打开时，Agent 记得 ta 学过什么，按遗忘程度安排复习，并逐步扩展到更多生活场景。

## 2. 功能需求

| 编号 | 功能 | 优先级 | 验收标准 |
|---|---|---|---|
| F02+ | 场景卡片选择扩展到多张卡 | P0 | 用户可用语音或点击在多个场景间选择 |
| F04+ | 会话结束语音选择“下次去哪” | P0 | `review` 后的下一步由学习者语音发起 |
| F06 | 跨场景同字迁移提示 | P1 | Agent 能在新场景主动引用旧字 |
| F07 | 部件意识教学（字族聚合） | P1 | 掌握 30–50 字后引入部件拆解 |
| F08 | “问字”语音工具 | P1 | 用户语音问字，Agent 返回场景素材 |
| F09 | 场景不熟悉降级路径 | P1 | 两级探测 + 拆子场景 + 平行类比 |
| F10 | 离线兜底（已学 Scene 静态展示） | P2 | 断网不白屏 |
| F11 | 方言变体 | P3（暂不做） | 预留 `dialect_variant` 字段 |

另有两项能力不对应单独功能编号，但需要在后续期次落地：

- **跨会话掌握判定**：一期积累的 `MasteryEvidence` 开始参与掌握判定，点亮的字可以变成“已掌握”；
- **复习机制**：同场景变体复现、跨场景迁移复现、SRS 调度（见 overview 第 5 节）。

**场景规模**：5–8 个 Scene——手机操作（打电话、发微信）、生活场景（买菜、坐车、看病挂号）、复习/自由练习场景。

**身份**：一期不做登录。如果后续引入账号，需要把设备上的匿名 `learner_id` 及其数据迁移到账号下，不能让老用户“从头再来”。

## 3. 里程碑

| 阶段 | 周期 | 交付物 |
|---|---|---|
| M3 复习机制 | 第5–6周 | 跨场景迁移 + SRS 调度 + 变体复现 |
| M4 规模化 | 第7–8周 | 5–8 个 Scene + 部件意识 + 问字工具 |
| M5 打磨上线 | 第9–10周 | 离线兜底 + 性能优化 + 开源 README |

## 4. 指标

**埋点三指标**（对应 overview 第 6 节）：
- 掌握度：`record_mastery_evidence` 写入时记录间隔 3/7 天识别正确率。
- 迁移：跨场景同字识别正确率。
- 动力持续性：周活跃天数、会话完成率、自主选择比例。

三指标交叉定位问题层：掌握涨迁移不涨 → 场景绑定太具体；迁移涨活跃跌 → 动力设计问题；两者涨完成率低 → 单次认知负荷过高。

---

# 第二部分：技术方案

## 1. 工具层扩展

| 工具 | 输入 | 输出 |
|---|---|---|
| `get_next_scene_candidates` | `learner_id` | 含 SRS 加权的 Scene 候选列表 |
| `lookup_word` | `word` | 图片+例句+跟读素材（“问字”工具） |

`search_scene_assets` 从结构化查询升级为向量检索 + 结构化查询（L4 语义记忆）。

## 2. 持久化

- 一期起即使用 PostgreSQL，规模化无需迁移数据库；
- L4 向量库选 pgvector（与 PostgreSQL 同库）或 Chroma。

## 3. 离线兜底

Service Worker 缓存已学 Scene 的 TeachingUnit 和 Asset；网络中断时静态展示“当前在学什么”，不白屏。

性能目标：离线首屏 ≤1s（Service Worker 缓存命中）。

## 4. 记忆系统完整形态

记忆系统同时服务两个对象：学习者要记住字，Agent 要记住学习者。设计的关键是让它们共用一套数据层，但在不同粒度上读写。

| 层 | 名称 | 内容 | 存储 | 生命周期 | 谁在用 |
|---|---|---|---|---|---|
| L0 | 会话内记忆 | 当前对话轮次、当前 TeachingUnit 状态 | 前端状态 + Bridge 内存 | 会话结束丢弃或摘要 | Agent 维持对话连贯性 |
| L1 | 学习者状态 | 掌握/挣扎的字、场景进度、最近 mastery evidence | PostgreSQL | 永久，持续更新 | thinking 决策的核心依据 |
| L2 | 学习轨迹 | 会话摘要、关键事件 | 事件流（append-only log） | 永久，定期压缩 | 生成“你上次学了什么”的开场、发现失败模式 |
| L3 | 策略记忆 | 用户对各教学策略的反应 | 与 L1 同库的偏好表 | 永久，平滑更新 | teaching 阶段选择 fallback 策略 |
| L4 | 语义记忆 | Scene/TeachingUnit/Asset 的向量索引 | 向量库（pgvector/Chroma） | 随内容更新 | tool_call 阶段 RAG 检索 |

L0 和 L1 是 LearnerState 的拆分：L0 是“这次会话里发生了什么”，L1 是“这个人现在处于什么状态”。分开的原因是——L0 可以很重（完整对话历史），但只在会话内有效；L1 必须很轻（结构化字段），因为 Agent 每次 thinking 都要读它。

一期只用了 L0–L2 且 L1、L2 只写不读（见 [phase-1-mvp.md](phase-1-mvp.md) 技术方案第 11 节）。后续期次新增的部分如下。

### 4.1 写入规则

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

`hasDifferentSessions` 依赖 `MasteryEvidence.session_id`（一期已写入），检查证据来自至少两个不同会话。

**读取 L2（会话摘要）**——`SessionSummary` 结构见 [phase-1-mvp.md](phase-1-mvp.md) 技术方案 11.2，一期只写不读，后续开始用于开场策略：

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

### 4.2 读取规则

| Agent 阶段 | 读什么 | 用来做什么 |
|---|---|---|
| thinking | L1 + L2 最近 3 条摘要 + L3 策略偏好 | 决定今天教什么、从哪个 stage 开始、用哪种 fallback |
| tool_call | L4（RAG 检索 Asset） | 取图片、例句、界面截图 |
| teaching | L1 的 `struggling_words` + L3 的偏好 | 选择当前 unit 的 fallback 策略 |
| review | L1 的 mastery evidence 时间戳 + L2 的会话分布 | 计算 SRS 强度，影响 `next_scene_candidates` 排序 |
| 会话开场 | L2 最近一条摘要 | 生成语音开场：“上次你学会了‘买’，今天我们去坐公交” |

会话开场的读取是最容易被忽略但最重要的：用户回来时，Agent 第一句话必须让 ta 感到“系统记得我”。

### 4.3 衰减与压缩

- **L1 的 mastery evidence 随时间衰减**：超过 90 天聚合成“记忆强度”分数，原始记录归档。
- **L2 的会话摘要定期压缩**：每周生成周摘要，日摘要保留 4 周后归档，周摘要永久保留。
- **L3 的策略偏好平滑窗口**：只统计最近 20 次使用记录。
- **原始音频不存**：STT 转写和判定结果写入 L0/L1，音频本身不落盘。

### 4.4 SRS 在记忆系统里的位置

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

## 5. 上下文压缩

### 5.1 为什么这个项目需要压缩：Agent 的“推理空间”比历史空间更稀缺

上下文压缩在通用 Agent 里的目标是“让会话不溢出窗口”。但在 LifeWords 里，真正的约束不是窗口溢出，而是 Agent 的推理轮次被历史对话挤到没有足够空间。Bud ContextCompact 2.0 的实证研究指出，没有压缩时长会话的主要失败模式不是历史溢出，而是“一个推理轮次耗尽了历史留给它的空间”。对 LifeWords 而言，Agent 在 thinking 阶段需要足够的空间做教学决策——判断当前 stage、选择 fallback 策略、决定下一句说什么。如果历史消息占满了窗口，thinking 的推理质量会直接下降，表现为教学脚本漂移或 fallback 选择失当。

因此，LifeWords 的压缩目标不是“不超窗口”，而是**让 thinking 始终有足够的推理预算**。

### 5.2 压缩触发时机：早触发优于晚触发

Bud 的阈值研究发现，压缩只在触发得足够早、给推理留出空间时才产生正向收益：24K 阈值下长会话准确率提升 13.9 个百分点，而 48K 阈值下压缩在 50 个会话中只运行了 4 次，效果等同于不压缩。这意味着等到接近窗口上限才触发压缩，是错误策略。

LifeWords 的触发规则：

```typescript
const COMPACTION_TRIGGER = 0.55;  // 窗口占用达到 55% 即触发
const COMPACTION_TARGET  = 0.40;  // 压缩后目标占用
const KEEP_RECENT_TURNS = 6;      // 保留最近 6 轮完整消息
```

55% 的触发阈值远低于“接近溢出”，目的是在压缩完成后，thinking 仍有约 60% 的窗口用于推理和工具结果注入。

### 5.3 压缩策略：滑动窗口 + 结构化摘要，不做纯截断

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

### 5.4 压缩的成本

压缩不是零成本的：它是一次额外的 LLM 调用，Bud 的实测中每次摘要的中位耗时是 161 秒。LifeWords 的会话通常不会长达 45 分钟，但压缩调用的 token 成本和延迟仍然需要被预算：

- **Token 成本**：每次压缩调用计入 thinking 阶段的 token 预算，在 Bridge 的 Token 成本控制里单独归因。
- **延迟**：压缩调用在会话的空闲间隙执行（比如用户切换场景卡片时），而不是阻塞在当前轮次的流式响应路径上。如果压缩来不及完成，本轮先用滑动窗口兜底，不等待摘要。

### 5.5 与记忆系统的分工：压缩不是记忆

上下文压缩处理的是 **L0 会话内记忆**的窗口管理，它不替代 L1 和 L2。压缩只影响“当前会话的对话历史如何进入下一次 LLM 调用”，不影响持久化的学习者状态。即使压缩丢失了某条原始交互的细节，L1 和 L2 中的结构化证据仍然存在。

## 6. 评测扩展

在一期评测体系（[phase-1-mvp.md](phase-1-mvp.md) 技术方案第 12 节）基础上：

- **新增轨迹检查点**：`get_next_scene_candidates` 返回的排序是否包含了 SRS 权重；
- **新增评测路径**：不熟悉场景路径——`scene_priming` 分支和 `parallel_scene_analogies` 分支各生成对应的期望行为；
- **扩展范围**：每个新 Scene 至少 15–20 条评测用例，规模化后覆盖 5–8 个 Scene。

## 7. 新增技术风险

| 风险 | 影响 | 兜底 |
|---|---|---|
| 用户对场景不熟悉 | 教学失去附着点 | 两级探测 + 子场景拆分 + 平行场景类比 + `scene_priming` |
| 网络不稳定 | 会话中断 | 在 SSE 断线重连之外，增加 Service Worker 离线兜底 |
| 匿名身份丢失 | 老用户学习记录断档 | 引入账号时提供匿名数据迁移 |
