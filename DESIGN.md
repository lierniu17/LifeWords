---
version: "alpha"
name: "LifeWords · 暖白大字"
description: "面向成年文盲的语音优先识字产品。遵循 60-30-10 法则：70% 暖白底 + 暖墨字，20% 中性结构，10% 深蓝行动色。以 V1「大字高对比」的硬指标为骨，取 V2 的暖调中和掉医疗设备的冷感。"

colors:
  primary:
    6: "#0B57D0"
    5: "#1A6BE0"
    7: "#0842A0"
    1: "#E8F0FE"
  secondary:
    6: "#146C43"
    5: "#1B8A56"
    7: "#0E5233"
    1: "#E6F4EC"
  neutral:
    bg-layout: "#FBF8F3"
    bg-container: "#FFFFFF"
    border: "#B3ADA4"
    divider: "#E2DCD3"
    text-primary: "#241F1A"
    text-secondary: "#4A443C"
    text-disabled: "#7A736A"
  status:
    success: { 1: "#E6F4EA", 6: "#146C43", 7: "#0E5233" }
    warning: { 1: "#FEF3E0", 6: "#B45309", 7: "#8A3F07" }
    error:   { 1: "#FCE8E6", 6: "#C5221F", 7: "#9C1B18" }
    info:    { 1: "#E8F0FE", 6: "#0B57D0", 7: "#0842A0" }

typography:
  font-family: "'Noto Sans SC', 'Source Han Sans SC', system-ui, sans-serif"
  display: { size: "64px", weight: "700", line-height: "108.8px" }   # 1.7 倍行高
  h1: { size: "32px", weight: "700", line-height: "44px" }
  h2: { size: "24px", weight: "600", line-height: "36px" }
  body-lg: { size: "20px", weight: "400", line-height: "34px" }
  body-md: { size: "18px", weight: "400", line-height: "30px" }
  caption: { size: "18px", weight: "400", line-height: "30px" }        # 最小字号 18px，不设更小的档

spacing:
  xs: "8px"
  sm: "16px"
  md: "24px"
  lg: "32px"
  xl: "48px"
  xxl: "64px"

rounded:
  sm: "12px"
  md: "20px"
  lg: "28px"
  full: "9999px"

components:
  basics:
    Button:
      description: "最小可点击单元，全屏唯一主操作。触控高度不低于 64px。"
      variants:
        primary: { bg: "colors.primary.6", text: "#FFFFFF", hover-bg: "colors.primary.5", active-bg: "colors.primary.7" }
        secondary: { bg: "#FFFFFF", text: "colors.primary.6", border: "colors.primary.6", hover-bg: "colors.primary.1" }
        ghost: { bg: "transparent", text: "colors.neutral.text-secondary" }
      sizes:
        lg: { height: "72px", padding: "spacing.sm spacing.lg", font: "body-lg" }
        md: { height: "64px", padding: "spacing.sm spacing.md", font: "body-md" }
      radius: "rounded.sm"
      states:
        pressed: { scale: "0.98", bg: "colors.primary.7" }
        disabled: { bg: "colors.neutral.divider", text: "colors.neutral.text-disabled" }
    OptionTile:
      description: "候选字块。听音选形的唯一操作单元，四选一或二选一。"
      variants:
        default: { bg: "#FFFFFF", text: "colors.neutral.text-primary", border: "colors.neutral.border" }
        selected: { bg: "colors.primary.1", text: "colors.primary.6", border: "colors.primary.6" }
        narrowed: { bg: "#FFFFFF", text: "colors.neutral.text-primary", border: "colors.primary.6" }
        answered-correct: { bg: "colors.status.success.1", text: "colors.status.success.6", border: "colors.status.success.6" }
      sizes:
        lg: { width: "136px", height: "136px", font: "display" }
        md: { width: "136px", height: "96px", font: "h1" }
      radius: "rounded.md"
      states:
        pressed: { scale: "0.97" }
    ProgressBar:
      description: "细进度条。只表达「走了多远」，不是成就系统。"
      variants:
        group: { bg: "colors.neutral.divider", fill: "colors.primary.6", height: "8px" }
        phase: { bg: "colors.neutral.divider", fill: "colors.primary.6", height: "6px" }
      radius: "rounded.full"
    Banner:
      description: "页面顶部的一条状态提示。"
      variants:
        offline: { bg: "colors.status.warning.1", text: "colors.status.warning.7" }
        degraded: { bg: "colors.status.info.1", text: "colors.status.info.7" }
      height: "48px"
    Skeleton:
      description: "加载占位，按真实结构勾出灰块，不用转圈。"
      bg: "colors.neutral.divider"
      radius: "rounded.sm"
    Icon:
      description: "线性图标，笔画 2.5px，尺寸 32/48px。所有图标必须有语音等价物。"

  composites:
    SceneBackground:
      description: "常驻的「来电界面」背景。整个会话都停在这一屏，它是场景连续性的载体。"
      variants:
        active: { bg: "#FFFFFF", border: "colors.neutral.border" }
        dimmed: { bg: "colors.neutral.bg-container", decorationOpacity: "40%", note: "40% 只作用于装饰形状；来电人姓名等文字保持 secondary 墨色以满足 4.5:1" }
    TeachingCard:
      description: "浮在背景之上的教学卡片，承载当前这一个字或这一题。"
      variants:
        scene-priming: { bg: "#FFFFFF", border: "colors.neutral.border", radius: "rounded.md" }
        icon-guided: { bg: "#FFFFFF", border: "colors.neutral.text-primary", radius: "rounded.md" }
        text-priority: { bg: "#FFFFFF", border: "colors.neutral.text-primary", radius: "rounded.md" }
        real-interface: { bg: "#FFFFFF", border: "colors.neutral.text-primary", radius: "rounded.md" }
        feedback: { bg: "#FFFFFF", border: "colors.status.success.6", radius: "rounded.md" }
      padding: "spacing.md"
    OptionGrid:
      description: "候选字块的排布容器。二乘二或一乘二，块间距固定。"
      gap: "spacing.sm"
    WordCard:
      description: "一个目标字的可视化卡片，用于组末与会话末。"
      variants:
        lit: { bg: "colors.neutral.bg-container", border: "colors.neutral.border", text: "colors.neutral.text-primary" }
        pending: { bg: "colors.neutral.bg-container", border: "colors.neutral.divider", text: "colors.neutral.text-disabled" }
      sizes:
        lg: { width: "96px", height: "128px", font: "h1" }
        md: { width: "64px", height: "82px", font: "h2" }
      radius: "rounded.sm"
    MicButton:
      description: "麦克风按钮。跟读与复述环节用它，永远只有一个。"
      size: "80px"
      bg: "colors.primary.6"
      radius: "rounded.full"
      states:
        listening: { ring: "colors.primary.1", pulse: "true" }
    FallbackHint:
      description: "降难度时的提示层。三级共用这一个组件的三个变体。"
      variants:
        level-1: { bg: "colors.primary.1", text: "colors.primary.7" }
        level-2: { bg: "colors.status.warning.1", text: "colors.status.warning.7" }
        level-3: { bg: "colors.secondary.1", text: "colors.secondary.7" }
      radius: "rounded.sm"

  business:
    ScenePickerCard:
      description: "场景选择卡。一期只有「打电话」一张。"
      variants:
        idle: { bg: "#FFFFFF", border: "colors.neutral.text-primary" }
        loading: { bg: "colors.neutral.bg-container", border: "colors.neutral.divider" }
      radius: "rounded.md"
    GroupIntro:
      description: "一组字开场的标题卡，只出现一次。"
      bg: "#FFFFFF"
      border: "colors.neutral.text-primary"
      radius: "rounded.md"
    GroupEndCelebration:
      description: "组末轻量确认。一个面板 + 一句话 + 该组点亮字的小卡片，两秒后自动继续。不显示进度条、不显示按钮——它的作用是让学习者知道「这一组我认下了」，不是庆祝。"
      bg: "colors.neutral.bg-layout"
      duration: "2000ms"
    SessionSummaryGrid:
      description: "会话末的全部点亮卡片网格。"
      gap: "spacing.sm"
    RecapPrompt:
      description: "收尾复述。不计入任何判定，必须有「直接结束」的出口。"
      bg: "#FFFFFF"
      border: "colors.primary.6"
      radius: "rounded.md"
    ResumeCard:
      description: "用户关掉页面再回来时的恢复卡，从字组开头接上。"
      bg: "#FFFFFF"
      border: "colors.neutral.text-primary"
      radius: "rounded.md"
    EmptySessionState:
      description: "一个字都没点亮时的结束态。不写「未完成」，不承诺下次。"
      bg: "colors.neutral.bg-layout"
---

# LifeWords · 暖白大字 Design System

## 1. Overview & Color Palette Strategy

- **70% Dominant**：`colors.neutral.bg-layout` 暖白 `#FBF8F3` 承担页面底色，卡片用纯白浮起来。不用灰底、不用投影——界面是一张有体温的纸。
- **20% Secondary**：暖灰边框与暖墨文字构建骨架。边框一律 2px，因为 1px 在低端安卓的廉价屏上会消失。
- **10% Accent**：`colors.primary.6` 深蓝只承担**三类语义**——主操作按钮（含麦克风）、当前选中的候选块、进度条已走完的部分。按语义用，不按次数数。状态色只在兜底与失败提示里出现。

## 2. Typography & Rhythm Layout

- **字号从 18px 起**，正文 18、大正文 20、目标字 64。这是整套系统的核心决定：用户不识字的根因之一就是字太小。
- **行高一律 1.7 倍**，中文方块字在密排时辨识度下降。目标字 64px 对应行高 108.8px，不是 76px——大字的行高压得比 1.7 紧会显得头重脚轻。
- **间距只有五档**（8/16/24/32/48/64），组内 16、组间 32。绝不出现 20px 这种数。
- 对齐：所有内容左对齐，只有按钮文字居中。**不做右对齐的数字表**——这个产品里没有需要纵向比大小的数字。

## 3. Interaction Dynamics & Flow Control

- **没有抽屉、没有弹窗、没有跳转。** 整个会话是一条直线，所有变化都发生在「卡片」这一层。
- 按下反馈 200ms 内完成：缩放 0.98 + 变深一档。
- 组末卡片停留 2000ms 后自动继续，不需要点。

## 4. Edge Cases & Adaptation Layout

- 窄屏 320px 是底线：候选块从 136px 缩到 128px，二乘二不变。
- 最长文本（来电人姓名）单行截断，不做两行——两行会把接听按钮挤出屏幕。
- 空态、骨架屏都是完整页面，不是一块灰。

## 5. Do's & Don'ts

- **DO**：主操作永远只有一个；触控目标不小于 64px；所有图标配语音。
- **DON'T**：不用纯黑 #000000 作正文色；不用小于 16px 的字；不用任何需要「学一下才会用」的交互；**本产品只有亮色一套，不做暗色模式**——深色底对白内障术后的老人有眩光与光晕问题。
