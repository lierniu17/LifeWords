import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { expect, fn, userEvent, within } from "storybook/test";
import { EmptySessionState } from "./EmptySessionState.tsx";

const meta = {
  title: "Business/EmptySessionState",
  component: EmptySessionState,
  args: { onRetry: fn() },
} satisfies Meta<typeof EmptySessionState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const card = within(canvasElement).getByRole("region", { name: "本次会话结束" });
    await expect(card).toHaveAttribute(
      "data-voice-cue",
      "今天先到这儿。一个字都没点亮，也没关系。",
    );

    // The wording contract: a complete end, not a failure and not a teaser for
    // a future session.
    expect(canvasElement.textContent).not.toMatch(/未完成|下次/);

    await userEvent.click(within(canvasElement).getByRole("button", { name: "再试一次" }));
    await expect(args.onRetry).toHaveBeenCalledTimes(1);
  },
};

export const CustomMessage: Story = {
  args: { message: "今天一个字都没点亮，也还是你的时间。" },
};
