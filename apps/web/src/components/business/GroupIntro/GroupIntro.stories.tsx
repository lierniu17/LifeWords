import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { expect, fn, userEvent, within } from "storybook/test";
import { GroupIntro } from "./GroupIntro.tsx";

const meta = {
  title: "Business/GroupIntro",
  component: GroupIntro,
  args: { groupIndex: 1, words: ["谁", "妈", "家"], onStart: fn() },
} satisfies Meta<typeof GroupIntro>;

export default meta;
type Story = StoryObj<typeof meta>;

export const GroupOne: Story = {
  play: async ({ canvasElement, args }) => {
    const card = within(canvasElement).getByRole("article", { name: "第 1 组开场" });
    await expect(card).toHaveAttribute("data-voice-cue", "第 1 组，3 个字：谁、妈、家");
    expect(canvasElement.querySelectorAll('[data-variant="pending"]')).toHaveLength(3);

    const start = within(canvasElement).getByRole("button", { name: "开始" });
    expect(parseFloat(getComputedStyle(start).height)).toBeGreaterThanOrEqual(64);
    await userEvent.click(start);
    await expect(args.onStart).toHaveBeenCalledTimes(1);
  },
};

export const GroupTwo: Story = {
  args: { groupIndex: 2, words: ["接", "喂", "听", "说"] },
};

export const GroupThree: Story = {
  args: { groupIndex: 3, words: ["打", "电", "话", "通"] },
};

export const GroupFour: Story = {
  args: { groupIndex: 4, words: ["挂", "断", "时", "回"] },
};
