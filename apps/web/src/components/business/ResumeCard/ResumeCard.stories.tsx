import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { expect, fn, userEvent, within } from "storybook/test";
import { ResumeCard } from "./ResumeCard.tsx";

const meta = {
  title: "Business/ResumeCard",
  component: ResumeCard,
  args: { groupIndex: 2, words: ["接", "喂", "听", "说"], onResume: fn() },
} satisfies Meta<typeof ResumeCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const card = within(canvasElement).getByRole("article", { name: "继续学习" });
    await expect(card).toHaveAttribute("data-voice-cue", "接着学，从第 2 组开头接上。");
    // The resume point is stated in words, not hidden in state.
    await expect(within(canvasElement).getByText("从第 2 组开头接上。")).toBeInTheDocument();
    expect(canvasElement.querySelectorAll('[data-variant="pending"]')).toHaveLength(4);

    const resume = within(canvasElement).getByRole("button", { name: "继续学" });
    expect(parseFloat(getComputedStyle(resume).height)).toBeGreaterThanOrEqual(64);
    await userEvent.click(resume);
    await expect(args.onResume).toHaveBeenCalledTimes(1);
  },
};

export const WithoutWordPreview: Story = {
  args: { words: [] },
};
