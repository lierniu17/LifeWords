---
version: "alpha"
name: "LifeWords · 暖纸质"
description: "面向成年文盲的语音优先识字产品。遵循 60-30-10 法则：65% 米黄纸底，25% 暖棕结构与墨色文字，10% 陶土红行动色。整套系统要像一本大字书，不像一个考试系统。"

colors:
  primary:
    6: "#9A4A1F"
    5: "#B25A28"
    7: "#7A3A17"
    1: "#F6E9DE"
  secondary:
    6: "#3F6B4F"
    5: "#4E8261"
    7: "#31543E"
    1: "#E7EFE7"
  neutral:
    bg-layout: "#F7F1E6"
    bg-container: "#FFFCF5"
    border: "#C9BBA4"
    divider: "#E4D9C6"
    text-primary: "#2E2A24"
    text-secondary: "#5C554B"
    text-disabled: "#9C9284"
  status:
    success: { 1: "#E7EFE7", 6: "#3F6B4F", 7: "#31543E" }
    warning: { 1: "#F8EEDA", 6: "#A16207", 7: "#7E4D06" }
    error:   { 1: "#F7E3DE", 6: "#A83A2A", 7: "#862D21" }
    info:    { 1: "#E8EEF3", 6: "#3B5F7A", 7: "#2E4B61" }

typography:
  font-family: "'Noto Serif SC', 'Source Han Serif SC', Georgia, serif"
  display: { size: "60px", weight: "600", line-height: "76px" }
  h1: { size: "30px", weight: "600", line-height: "44px" }
  h2: { size: "23px", weight: "600", line-height: "36px" }
  body-lg: { size: "19px", weight: "400", line-height: "33px" }
  body-md: { size: "17px", weight: "400", line-height: "29px" }
  caption: { size: "14px", weight: "400", line-height: "24px" }

spacing:
  xs: "8px"
  sm: "16px"
  md: "24px"
  lg: "32px"
  xl: "48px"
  xxl: "64px"

rounded:
  sm: "10px"
  md: "18px"
  lg: "26px"
  full: "9999px"

components:
  basics:
    Button:
      description: "最小可点击单元，全屏唯一主操作。触控高度不低于 64px。"
      variants:
        primary: { bg: "colors.primary.6", text: "#FFFFFF", hover-bg: "colors.primary.5", active-bg: "colors.primary.7", shadow: "0 2px 6px rgba(46,42,36,0.12)" }
        secondary: { bg: "colors.neutral.bg-container", text: "colors.primary.6", border: "colors.primary.6" }
        ghost: { bg: "transparent", text: "colors.neutral.text-secondary" }
      sizes:
        lg: { height: "72px", padding: "spacing.sm spacing.lg", font: "body-lg" }
        md: { height: "64px", padding: "spacing.sm spacing.md", font: "body-md" }
      radius: "rounded.sm"
      states:
        pressed: { scale: "0.985", bg: "colors.primary.7" }
        disabled: { bg: "colors.neutral.divider", text: "colors.neutral.text-disabled" }
    OptionTile:
      description: "候选字块。听音选形的唯一操作单元，四选一或二选一。"
      variants:
        default: { bg: "colors.neutral.bg-container", text: "colors.neutral.text-primary", border: "colors.neutral.border" }
        selected: { bg: "colors.primary.1", text: "colors.primary.7", border: "colors.primary.6" }
        narrowed: { bg: "colors.neutral.bg-container", text: "colors.neutral.text-primary", border: "colors.primary.6" }
        answered-correct: { bg: "colors.status.success.1", text: "colors.status.success.6", border: "colors.status.success.6" }
      sizes:
        lg: { width: "136px", height: "136px", font: "display" }
        md: { width: "136px", height: "96px", font: "h1" }
      radius: "rounded.md"
    ProgressBar:
      description: "细进度条。做成书签的形态：一条细线，不是成就条。"
      variants:
        group: { bg: "colors.neutral.divider", fill: "colors.primary.6", height: "6px" }
        phase: { bg: "colors.neutral.divider", fill: "colors.primary.6", height: "4px" }
      radius: "rounded.full"
    Banner:
      description: "页面顶部的一条状态提示。"
      variants:
        offline: { bg: "colors.status.warning.1", text: "colors.status.warning.7" }
        degraded: { bg: "colors.status.info.1", text: "colors.status.info.7" }
      height: "48px"
    Skeleton:
      description: "加载占位，按真实结构勾出灰块。"
      bg: "colors.neutral.divider"
      radius: "rounded.sm"
    Icon:
      description: "手绘感线性图标，笔画 2px，圆头。所有图标必须有语音等价物。"

  composites:
    SceneBackground:
      description: "常驻的「来电界面」背景，做成一张贴在桌上的照片的质感。"
      variants:
        active: { bg: "colors.neutral.bg-container", border: "colors.neutral.border", shadow: "0 4px 16px rgba(46,42,36,0.10)" }
        dimmed: { bg: "colors.neutral.bg-container", opacity: "50%" }
    TeachingCard:
      description: "浮在背景之上的教学卡片。像一张摊在桌上的字卡。"
      variants:
        icon-guided: { bg: "colors.neutral.bg-container", border: "colors.neutral.border", radius: "rounded.md" }
        text-priority: { bg: "colors.neutral.bg-container", border: "colors.neutral.border", radius: "rounded.md" }
        real-interface: { bg: "colors.neutral.bg-container", border: "colors.neutral.border", radius: "rounded.md" }
        feedback: { bg: "colors.status.success.1", border: "colors.status.success.6", radius: "rounded.md" }
      padding: "spacing.md"
      shadow: "0 6px 20px rgba(46,42,36,0.12)"
    OptionGrid:
      description: "候选字块的排布容器。"
      gap: "spacing.sm"
    WordCard:
      description: "一个目标字的可视化卡片，组末与会话末用。"
      variants:
        lit: { bg: "colors.neutral.bg-container", border: "colors.neutral.border", text: "colors.neutral.text-primary" }
        pending: { bg: "colors.neutral.bg-container", border: "colors.neutral.divider", text: "colors.neutral.text-disabled" }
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
        listening: { ring: "colors.primary.1", pulse: "true" }
    FallbackHint:
      description: "降难度时的提示层，三级共用三个变体。"
      variants:
        level-1: { bg: "colors.primary.1", text: "colors.primary.7" }
        level-2: { bg: "colors.status.warning.1", text: "colors.status.warning.7" }
        level-3: { bg: "colors.secondary.1", text: "colors.secondary.7" }
      radius: "rounded.sm"

  business:
    ScenePickerCard:
      description: "场景选择卡。一期只有「打电话」一张。"
      variants:
        idle: { bg: "colors.neutral.bg-container", border: "colors.neutral.border" }
        loading: { bg: "colors.neutral.bg-container", border: "colors.neutral.divider" }
      radius: "rounded.md"
    GroupIntro:
      description: "一组字开场的标题卡。"
      bg: "colors.neutral.bg-container"
      border: "colors.neutral.border"
      radius: "rounded.md"
    GroupEndCelebration:
      description: "组末轻量确认，两秒后自动继续。"
      bg: "colors.neutral.bg-layout"
      duration: "2000ms"
    SessionSummaryGrid:
      description: "会话末的全部点亮卡片网格。"
      gap: "spacing.sm"
    RecapPrompt:
      description: "收尾复述。不计入判定，必须有「直接结束」的出口。"
      bg: "colors.neutral.bg-container"
      border: "colors.primary.6"
      radius: "rounded.md"
    ResumeCard:
      description: "关掉页面再回来时的恢复卡。"
      bg: "colors.neutral.bg-container"
      border: "colors.neutral.border"
      radius: "rounded.md"
    EmptySessionState:
      description: "一个字都没点亮时的结束态。不写「未完成」。"
      bg: "colors.neutral.bg-layout"
---

# LifeWords · 暖纸质 Design System

## 1. Overview & Color Palette Strategy

- **65% Dominant**：`colors.neutral.bg-layout` 米黄 `#F7F1E6`，像一本旧书的内页。纸感是这个方案的全部主张——它让「学习」看起来不像「进考场」。
- **25% Secondary**：暖棕边框、墨色文字（`#2E2A24`，不是黑）。卡片用极轻的阴影，像纸叠在纸上。
- **10% Accent**：陶土红 `#9A4A1F` 只用于主操作与当前进度。绿色退到成功反馈的角落。

## 2. Typography & Rhythm Layout

- **衬线字体**（Noto Serif SC）承担标题与目标字。衬线在中文里更接近「书」的记忆，比黑体少一点系统感。
- 字号 17 起，目标字 60。行高 1.75，更松，像大字版读物。
- 间距模度 8 的倍数，但组间统一给 32——纸面需要留白才不显闷。

## 3. Interaction Dynamics & Flow Control

- 卡片进入用 240ms 的轻微上浮 + 淡入，像纸被放下来；不弹跳、不回弹。
- 没有抽屉和弹窗，所有变化都在卡片层。
- 组末卡片停 2000ms 自动继续。

## 4. Edge Cases & Adaptation Layout

- 窄屏 320px：纸边距从 24 收到 16，卡片变窄不变矮。
- 长名字单行截断 + 省略号。
- 空态用一张手绘感的空桌子插画，不是灰块。

## 5. Do's & Don'ts

- **DO**：让每一屏看起来像「翻一页」；保持纸的质感统一；目标字永远比周围大两档以上。
- **DON'T**：不用纯白 `#FFFFFF` 作大面积底；不用纯黑正文；不用高饱和的彩色填充块。
