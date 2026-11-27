---
version: "alpha"
name: "LifeWords · 影像主导"
description: "面向成年文盲的语音优先识字产品。遵循 60-30-10 法则：60% 由真实照片与真机截图占据，30% 深色半透明浮层承担文字，10% 琥珀色行动点。界面退到最少，让「手机屏幕上的那个东西」成为主体。"

colors:
  primary:
    6: "#F0A020"
    5: "#F7B44D"
    7: "#C97F0E"
    1: "#3A2E1A"
  secondary:
    6: "#4FA8A0"
    5: "#6CBDB5"
    7: "#3A827B"
    1: "#1D2F2D"
  neutral:
    bg-layout: "#12100E"
    bg-container: "#201C18"
    border: "#4A423B"
    divider: "#332D28"
    text-primary: "#F3EDE4"
    text-secondary: "#C4B9AB"
    text-disabled: "#7E7368"
  status:
    success: { 1: "#1E2B22", 6: "#5FAF7A", 7: "#7CC492" }
    warning: { 1: "#33260F", 6: "#E0A33A", 7: "#F2BB5C" }
    error:   { 1: "#33170F", 6: "#E2694B", 7: "#F0856A" }
    info:    { 1: "#1B2630", 6: "#5C94C4", 7: "#7FAED6" }

typography:
  font-family: "'Noto Sans SC', system-ui, sans-serif"
  display: { size: "56px", weight: "700", line-height: "70px" }
  h1: { size: "28px", weight: "700", line-height: "40px" }
  h2: { size: "22px", weight: "600", line-height: "34px" }
  body-lg: { size: "18px", weight: "400", line-height: "32px" }
  body-md: { size: "16px", weight: "400", line-height: "28px" }
  caption: { size: "13px", weight: "400", line-height: "22px" }

spacing:
  xs: "8px"
  sm: "16px"
  md: "24px"
  lg: "32px"
  xl: "48px"
  xxl: "64px"

rounded:
  sm: "8px"
  md: "16px"
  lg: "24px"
  full: "9999px"

components:
  basics:
    Button:
      description: "最小可点击单元。半透明浮层上的主操作，触控高度不低于 64px。"
      variants:
        primary: { bg: "colors.primary.6", text: "#1A1408", hover-bg: "colors.primary.5", active-bg: "colors.primary.7" }
        secondary: { bg: "rgba(243,237,228,0.12)", text: "colors.neutral.text-primary", border: "rgba(243,237,228,0.32)" }
        ghost: { bg: "transparent", text: "colors.neutral.text-secondary" }
      sizes:
        lg: { height: "72px", padding: "spacing.sm spacing.lg", font: "body-lg" }
        md: { height: "64px", padding: "spacing.sm spacing.md", font: "body-md" }
      radius: "rounded.sm"
      states:
        pressed: { scale: "0.98", bg: "colors.primary.7" }
        disabled: { bg: "colors.neutral.divider", text: "colors.neutral.text-disabled" }
    OptionTile:
      description: "候选字块。浮在照片上的四选一，半透明底保证照片仍可见。"
      variants:
        default: { bg: "rgba(243,237,228,0.10)", text: "colors.neutral.text-primary", border: "rgba(243,237,228,0.28)" }
        selected: { bg: "rgba(240,160,32,0.22)", text: "colors.primary.5", border: "colors.primary.6" }
        narrowed: { bg: "rgba(243,237,228,0.10)", text: "colors.neutral.text-primary", border: "colors.primary.6" }
        answered-correct: { bg: "rgba(95,175,122,0.20)", text: "colors.status.success.7", border: "colors.status.success.6" }
      sizes:
        lg: { width: "136px", height: "136px", font: "display" }
        md: { width: "136px", height: "96px", font: "h1" }
      radius: "rounded.md"
      backdrop: "blur(8px)"
    ProgressBar:
      description: "细进度条，压在画面顶部。"
      variants:
        group: { bg: "rgba(243,237,228,0.16)", fill: "colors.primary.6", height: "6px" }
        phase: { bg: "rgba(243,237,228,0.16)", fill: "colors.primary.6", height: "4px" }
      radius: "rounded.full"
    Banner:
      description: "页面顶部状态提示。"
      variants:
        offline: { bg: "rgba(224,163,58,0.18)", text: "colors.status.warning.7" }
        degraded: { bg: "rgba(92,148,196,0.18)", text: "colors.status.info.7" }
      height: "48px"
    Skeleton:
      description: "加载占位。"
      bg: "colors.neutral.divider"
      radius: "rounded.sm"
    Icon:
      description: "白色线性图标，笔画 2px。所有图标必须有语音等价物。"

  composites:
    SceneBackground:
      description: "整屏的真实照片或真机截图。它不是背景装饰，它就是内容本身。"
      variants:
        active: { overlay: "linear-gradient(180deg, rgba(18,16,14,0) 40%, rgba(18,16,14,0.85) 100%)" }
        dimmed: { filter: "brightness(0.45) saturate(0.7)" }
    TeachingCard:
      description: "底部半透明浮层，承载当前这个字或这一题。"
      variants:
        icon-guided: { bg: "rgba(18,16,14,0.72)", radius: "rounded.lg" }
        text-priority: { bg: "rgba(18,16,14,0.72)", radius: "rounded.lg" }
        real-interface: { bg: "rgba(18,16,14,0.78)", radius: "rounded.lg" }
        feedback: { bg: "rgba(30,43,34,0.85)", radius: "rounded.lg" }
      padding: "spacing.md"
      backdrop: "blur(16px)"
    OptionGrid:
      description: "候选字块的排布容器。"
      gap: "spacing.sm"
    WordCard:
      description: "目标字的可视化卡片，压在照片上。"
      variants:
        lit: { bg: "rgba(243,237,228,0.10)", border: "rgba(243,237,228,0.32)", text: "colors.neutral.text-primary" }
        pending: { bg: "rgba(243,237,228,0.04)", border: "rgba(243,237,228,0.12)", text: "colors.neutral.text-disabled" }
      sizes:
        lg: { width: "96px", height: "128px", font: "h1" }
        md: { width: "64px", height: "82px", font: "h2" }
      radius: "rounded.sm"
    MicButton:
      description: "麦克风按钮，永远只有一个。"
      size: "80px"
      bg: "colors.primary.6"
      radius: "rounded.full"
      states:
        listening: { ring: "rgba(240,160,32,0.25)", pulse: "true" }
    FallbackHint:
      description: "降难度时的提示条，三级共用三个变体。"
      variants:
        level-1: { bg: "rgba(240,160,32,0.18)", text: "colors.primary.5" }
        level-2: { bg: "rgba(224,163,58,0.20)", text: "colors.status.warning.7" }
        level-3: { bg: "rgba(79,168,160,0.20)", text: "colors.secondary.5" }
      radius: "rounded.sm"

  business:
    ScenePickerCard:
      description: "场景选择卡，整张是一张照片。一期只有「打电话」一张。"
      variants:
        idle: { bg: "rgba(243,237,228,0.08)", border: "rgba(243,237,228,0.24)" }
        loading: { bg: "colors.neutral.bg-container", border: "colors.neutral.divider" }
      radius: "rounded.lg"
    GroupIntro:
      description: "一组字开场的标题浮层。"
      bg: "rgba(18,16,14,0.72)"
      radius: "rounded.lg"
    GroupEndCelebration:
      description: "组末轻量确认，两秒后自动继续。"
      bg: "colors.neutral.bg-layout"
      duration: "2000ms"
    SessionSummaryGrid:
      description: "会话末的全部点亮卡片网格。"
      gap: "spacing.sm"
    RecapPrompt:
      description: "收尾复述。不计入判定，必须有「直接结束」的出口。"
      bg: "rgba(18,16,14,0.80)"
      border: "colors.primary.6"
      radius: "rounded.lg"
    ResumeCard:
      description: "关掉页面再回来时的恢复卡。"
      bg: "rgba(18,16,14,0.80)"
      border: "rgba(243,237,228,0.24)"
      radius: "rounded.lg"
    EmptySessionState:
      description: "一个字都没点亮时的结束态。照片退到很暗，只留一句话。"
      bg: "colors.neutral.bg-layout"
---

# LifeWords · 影像主导 Design System

## 1. Overview & Color Palette Strategy

- **60% Dominant**：真实照片与真机截图铺满整屏。它们不是配图，是教学的载体——用户最终要认的，就是「真手机上长什么样」。
- **30% Secondary**：深色半透明浮层（`rgba(18,16,14,0.72)` + 16px 模糊）承载所有文字与控件。浮层让照片始终在下面透出来。
- **10% Accent**：琥珀 `#F0A020` 只用于唯一的主操作与当前选中的候选块。在深色照片上，暖色比蓝色更容易被老年眼睛捕捉。

## 2. Typography & Rhythm Layout

- 无衬线，字重 400 起。字号 16 起，目标字 56。深色底上字重太细会糊，正文一律 400、标题 700。
- 行高 1.75，与浮层的留白配合。
- 所有文字都在浮层里，浮层内边距 24，文字永远不直接压在照片上。

## 3. Interaction Dynamics & Flow Control

- 浮层从底部升起（240ms，ease-out），照片保持不动——空间感来自「照片没换，只是盖了层东西」。
- 兜底三级通过浮层的颜色变化表达：琥珀 → 警告黄 → 青，颜色本身就是「难度条」。
- 没有抽屉、弹窗、跳转。

## 4. Edge Cases & Adaptation Layout

- 照片在窄屏上按 `object-fit: cover` 裁切，主体（手机/手/界面）永远居中。
- 长名字压在两行以内，超出截断。
- 空态让照片降到 25% 亮度，只留一句「今天先到这儿」。

## 5. Do's & Don'ts

- **DO**：让照片占主导；所有文字待在浮层里；用暖色而非冷色做行动点。
- **DON'T**：不要在照片上直接压小字；不要用浅色底（这一版靠深色才压得住照片）；不要给浮层加厚边框。
