import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { expect, fn, userEvent, within } from "storybook/test";
import { SessionSummaryGrid } from "../SessionSummaryGrid/SessionSummaryGrid.tsx";
import { RecapPrompt } from "./RecapPrompt.tsx";

const ALL_WORDS = [
  "谁",
  "妈",
  "家",
  "接",
  "喂",
  "听",
  "说",
  "打",
  "电",
  "话",
  "通",
  "挂",
  "断",
  "时",
  "回",
];

const meta = {
  title: "Business/RecapPrompt",
  component: RecapPrompt,
  args: { word: "回", onToggleListening: fn(), onEnd: fn() },
} satisfies Meta<typeof RecapPrompt>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const card = within(canvasElement).getByRole("article", { name: "收尾复述" });
    expect(getComputedStyle(card).borderTopColor).toBe("rgb(11, 87, 208)");

    const word = within(canvasElement).getByTestId("recap-word");
    expect(getComputedStyle(word).fontSize).toBe("64px");

    await userEvent.click(within(canvasElement).getByRole("button", { name: "开始复述" }));
    await expect(args.onToggleListening).toHaveBeenCalledTimes(1);
  },
};

export const DirectEnd: Story = {
  play: async ({ canvasElement, args }) => {
    const end = within(canvasElement).getByRole("button", { name: "直接结束" });
    // AC-20/AC-21: the exit is secondary (ghost), not a competing primary.
    await expect(end).toHaveAttribute("data-variant", "ghost");
    await userEvent.click(end);
    await expect(args.onEnd).toHaveBeenCalledTimes(1);

    expect(canvasElement.textContent).not.toMatch(/错了|不对|错误/);
  },
};

export const Listening: Story = {
  args: { listening: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("button", { name: "停止录音" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  },
};

// AC-20 + AC-21 together: full recap, then the optional repeat with a direct
// exit. The recap itself offers no next-step choice.
export const FullSessionEnd: Story = {
  render: (args) => (
    <div className="flex flex-col gap-lg">
      <SessionSummaryGrid words={ALL_WORDS} />
      <RecapPrompt {...args} />
    </div>
  ),
  play: async ({ canvasElement, args }) => {
    const summary = within(canvasElement).getByRole("region", { name: "今天的全部点亮" });
    await expect(summary).toHaveAttribute("data-count", "15");
    expect(within(summary).queryByRole("button")).toBeNull();
    expect(canvasElement.textContent).not.toMatch(/下次/);

    await userEvent.click(within(canvasElement).getByRole("button", { name: "开始复述" }));
    await expect(args.onToggleListening).toHaveBeenCalledTimes(1);

    await userEvent.click(within(canvasElement).getByRole("button", { name: "直接结束" }));
    await expect(args.onEnd).toHaveBeenCalledTimes(1);
  },
};
