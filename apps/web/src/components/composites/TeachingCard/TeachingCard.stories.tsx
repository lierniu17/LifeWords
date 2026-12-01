import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { FiPhoneCall } from "react-icons/fi";
import { expect, fn, userEvent, within } from "storybook/test";
import { TeachingCard } from "./TeachingCard.tsx";

// A plain neutral rectangle: an obvious placeholder, never a fake generated UI.
const SCREENSHOT =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='240' height='420'><rect width='240' height='420' fill='%23E2DCD3'/><text x='120' y='210' text-anchor='middle' font-size='16' fill='%234A443C'>真机截屏占位</text></svg>";

const meta = {
  title: "Composites/TeachingCard",
  component: TeachingCard,
  args: { word: "接", icon: <FiPhoneCall />, iconLabel: "电话", audioText: "接。" },
} satisfies Meta<typeof TeachingCard>;

export default meta;
type Story = StoryObj<typeof meta>;

// AC-7 / stage 0: picture + voice only. No target glyph may exist yet.
export const ScenePriming: Story = {
  args: { variant: "scene-priming", word: undefined, audioPlaying: true },
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByRole("article", { name: "场景铺垫" });
    await expect(card).toHaveAttribute("data-variant", "scene-priming");
    await expect(within(canvasElement).getByTestId("priming-visual")).toBeInTheDocument();
    expect(within(canvasElement).queryByTestId("target-word")).toBeNull();
    await expect(within(canvasElement).getByTestId("audio-cue")).toHaveAttribute(
      "data-audio-playing",
      "true",
    );
    await expect(card).toHaveAttribute("data-voice-cue", "接。");
  },
};

// AC-7 / stage 1: icon + word + highlighted audio; the word is boxed.
export const IconGuided: Story = {
  args: { variant: "icon-guided", audioPlaying: true },
  play: async ({ canvasElement }) => {
    const word = within(canvasElement).getByTestId("target-word");
    const style = getComputedStyle(word);
    expect(style.fontSize).toBe("64px");
    expect(parseFloat(style.lineHeight)).toBeCloseTo(108.8, 1);
    // Boxed highlight is structural, not a colour alone.
    expect(parseFloat(style.borderTopWidth)).toBe(2);
    expect(within(canvasElement).getByRole("img", { name: "电话" })).toBeInTheDocument();
    await expect(within(canvasElement).getByTestId("audio-cue")).toHaveAttribute(
      "data-audio-playing",
      "true",
    );
  },
};

// AC-7 / stage 2: icon recedes to 40%, the word grows relative to it.
export const TextPriority: Story = {
  args: { variant: "text-priority" },
  play: async ({ canvasElement }) => {
    const word = within(canvasElement).getByTestId("target-word");
    const wordStyle = getComputedStyle(word);
    expect(wordStyle.fontSize).toBe("64px");
    // Tailwind v4 scale utilities use the individual `scale` property.
    expect(wordStyle.scale).toContain("1.05");

    const icon = within(canvasElement).getByRole("img", { name: "电话" }).parentElement;
    expect(parseFloat(getComputedStyle(icon as HTMLElement).opacity)).toBe(0.4);
    const iconBox = getComputedStyle(within(canvasElement).getByRole("img", { name: "电话" }));
    expect(parseFloat(iconBox.width)).toBe(32);
  },
};

// AC-8: the real-interface variant must reference a screenshot asset; the word
// is highlighted over the real screen, not over a generated interface.
export const RealInterface: Story = {
  args: { variant: "real-interface", screenshotSrc: SCREENSHOT },
  play: async ({ canvasElement }) => {
    const slot = within(canvasElement).getByTestId("real-interface");
    await expect(slot).toHaveAttribute("data-asset-type", "ui_screenshot");
    expect(
      within(canvasElement).getByRole("img", { name: "真实手机来电界面截屏" }),
    ).toBeInTheDocument();
    await expect(within(canvasElement).getByTestId("target-highlight")).toHaveTextContent("接");
  },
};

export const RealInterfaceWithoutAsset: Story = {
  args: { variant: "real-interface" },
  play: async ({ canvasElement }) => {
    // A missing asset stays visible as a slot; it must not silently become a
    // generated-looking interface.
    const slot = within(canvasElement).getByTestId("real-interface");
    await expect(slot).toHaveAttribute("data-asset-type", "ui_screenshot-placeholder");
    // The empty slot carries no words: a learner cannot read, and developer
    // copy here reads as an instruction.
    expect(slot.textContent?.trim()).toBe("");
  },
};

// AC-13: positive feedback, never "错了" / "不对".
export const Feedback: Story = {
  args: { variant: "feedback", audioPlaying: false, feedbackText: "对了，这是接。" },
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByRole("article", { name: "教学卡片：接" });
    expect(getComputedStyle(card).borderTopColor).toBe("rgb(20, 108, 67)");
    // The visible line and the sr-only voice cue carry the same positive copy.
    expect(canvasElement.querySelector('[data-feedback="correct"]')?.textContent).toBe(
      "对了，这是接。",
    );
    expect(canvasElement.textContent).not.toMatch(/错了|不对|错误/);
  },
};

// AC-15 / AC-UI-8 level 1: the target glyph is visibly larger and bolder.
export const FallbackLevel1WordEnlarged: Story = {
  args: { variant: "icon-guided", fallbackLevel: 1 },
  play: async ({ canvasElement }) => {
    const word = within(canvasElement).getByTestId("target-word");
    const style = getComputedStyle(word);
    expect(style.fontWeight).toBe("800");
    expect(style.scale).toContain("1.1");
    await expect(canvasElement.querySelector("[data-fallback-level]")).toHaveAttribute(
      "data-fallback-level",
      "1",
    );
  },
};

// AC-15 / AC-UI-8 level 3: in text-priority the icon normally recedes, but level
// 3 brings it fully back at 48px.
export const FallbackLevel3IconReturns: Story = {
  args: { variant: "text-priority", fallbackLevel: 3 },
  play: async ({ canvasElement }) => {
    const icon = within(canvasElement).getByRole("img", { name: "电话" });
    const wrapper = icon.parentElement as HTMLElement;
    expect(wrapper).toHaveAttribute("data-icon-returned", "true");
    expect(parseFloat(getComputedStyle(wrapper).opacity)).toBe(1);
    expect(parseFloat(getComputedStyle(icon).width)).toBe(48);
  },
};

export const Replay: Story = {
  args: { variant: "icon-guided", onReplay: fn() },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "再听一遍" }));
    await expect(args.onReplay).toHaveBeenCalledTimes(1);
  },
};
