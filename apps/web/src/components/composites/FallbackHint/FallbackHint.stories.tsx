import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { FiPhoneCall } from "react-icons/fi";
import { expect, within } from "storybook/test";
import { OptionGrid } from "../OptionGrid/OptionGrid.tsx";
import { TeachingCard } from "../TeachingCard/TeachingCard.tsx";
import { FallbackHint, type FallbackHintLevel } from "./FallbackHint.tsx";

const meta = {
  title: "Composites/FallbackHint",
  component: FallbackHint,
  args: { level: 1, message: "再听一遍，这个字放大了。" },
} satisfies Meta<typeof FallbackHint>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Level1: Story = {
  play: async ({ canvasElement }) => {
    const hint = within(canvasElement).getByRole("status");
    await expect(hint).toHaveAttribute("data-fallback-level", "1");
    await expect(hint).toHaveAttribute("data-voice-cue", "第 1 级提示：再听一遍，这个字放大了。");
    expect(getComputedStyle(hint).backgroundColor).toBe("rgb(232, 240, 254)");
    const dots = canvasElement.querySelectorAll("[data-rung]");
    expect(dots).toHaveLength(3);
    expect(canvasElement.querySelectorAll('[data-active="true"]')).toHaveLength(1);
  },
};

export const Level2: Story = {
  args: { level: 2, message: "只剩两个字，慢慢看。" },
  play: async ({ canvasElement }) => {
    const hint = within(canvasElement).getByRole("status");
    expect(getComputedStyle(hint).backgroundColor).toBe("rgb(254, 243, 224)");
    expect(canvasElement.querySelectorAll('[data-active="true"]')).toHaveLength(2);
  },
};

export const Level3: Story = {
  args: { level: 3, message: "把图标加回来，看看它。" },
  play: async ({ canvasElement }) => {
    const hint = within(canvasElement).getByRole("status");
    expect(getComputedStyle(hint).backgroundColor).toBe("rgb(230, 244, 236)");
    expect(canvasElement.querySelectorAll('[data-active="true"]')).toHaveLength(3);
  },
};

// The session prints the prompt on the card below the strip, so the strip
// marks the rung only. The sentence stays announced, never printed twice.
export const Compact: Story = {
  args: { level: 1, message: "没关系，我再念一遍，慢慢看。", compact: true },
  play: async ({ canvasElement }) => {
    const hint = within(canvasElement).getByRole("status");
    await expect(hint).toHaveAttribute(
      "data-voice-cue",
      "第 1 级提示：没关系，我再念一遍，慢慢看。",
    );
    expect(canvasElement.querySelectorAll("[data-rung]")).toHaveLength(3);
    const sentence = within(canvasElement).getByText("没关系，我再念一遍，慢慢看。");
    expect(sentence.className).toContain("sr-only");
    // One row of rung marks, not the two-line strip (~84px).
    expect(hint.getBoundingClientRect().height).toBeLessThanOrEqual(64);
  },
};

const FOUR = [{ value: "接" }, { value: "按" }, { value: "拉" }, { value: "衔" }];
const TWO = [{ value: "接" }, { value: "按" }];

function Rung({ level, message }: { level: FallbackHintLevel; message: string }) {
  return (
    <section data-testid={`rung-${level}`} className="flex flex-col gap-sm">
      <FallbackHint level={level} message={message} />
      <TeachingCard
        variant="text-priority"
        word="接"
        icon={<FiPhoneCall />}
        iconLabel="电话"
        fallbackLevel={level}
      />
      <OptionGrid
        options={level === 1 ? FOUR : TWO}
        fallbackLevel={level}
        onSelect={() => undefined}
      />
    </section>
  );
}

// AC-15 / AC-UI-8 side by side: the three rungs differ structurally, so a user
// (or a test) can tell them apart without reading the hint sentence.
export const ThreeRungsSideBySide: Story = {
  render: () => (
    <div className="flex flex-col gap-lg">
      <Rung level={1} message="再听一遍，这个字放大了。" />
      <Rung level={2} message="只剩两个字，慢慢看。" />
      <Rung level={3} message="把图标加回来，看看它。" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const rung1 = within(canvasElement).getByTestId("rung-1");
    const rung2 = within(canvasElement).getByTestId("rung-2");
    const rung3 = within(canvasElement).getByTestId("rung-3");

    // Level 1: larger, bolder target word; still four candidates.
    const word1 = within(rung1).getByTestId("target-word");
    expect(getComputedStyle(word1).fontWeight).toBe("800");
    expect(getComputedStyle(word1).scale).toContain("1.1");
    expect(within(rung1).getAllByRole("button")).toHaveLength(4);

    // Level 2: two candidates, and the word is no longer enlarged/bold.
    expect(within(rung2).getAllByRole("button")).toHaveLength(2);
    const word2 = within(rung2).getByTestId("target-word");
    expect(getComputedStyle(word2).fontWeight).toBe("700");
    expect(getComputedStyle(word2).scale).toContain("1.05");

    // Level 3: two candidates plus a fully restored 48px icon.
    expect(within(rung3).getAllByRole("button")).toHaveLength(2);
    const icon3 = within(rung3).getByRole("img", { name: "电话" });
    expect(parseFloat(getComputedStyle(icon3).width)).toBe(48);
    const icon2 = within(rung2).getByRole("img", { name: "电话" });
    expect(parseFloat(getComputedStyle(icon2).width)).toBe(32);
    expect(
      parseFloat(
        getComputedStyle(
          within(rung2).getByRole("img", { name: "电话" }).parentElement as HTMLElement,
        ).opacity,
      ),
    ).toBe(0.4);
  },
};
