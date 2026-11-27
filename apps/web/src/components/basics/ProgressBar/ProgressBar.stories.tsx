import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { expect, within } from "storybook/test";
import { ProgressBar } from "./ProgressBar.tsx";

const meta = {
  title: "Basics/ProgressBar",
  component: ProgressBar,
  args: { value: 0.45, label: "第 1 组学习进度" },
} satisfies Meta<typeof ProgressBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Group: Story = {
  play: async ({ canvasElement }) => {
    const bar = within(canvasElement).getByRole("progressbar", { name: "第 1 组学习进度" });
    const style = getComputedStyle(bar);

    expect(parseFloat(style.height)).toBe(8);
    expect(parseFloat(style.borderTopLeftRadius)).toBe(9999);
    expect(style.backgroundColor).toBe("rgb(226, 220, 211)");
    await expect(bar).toHaveAttribute("value", "0.45");
    await expect(bar).toHaveAttribute("aria-valuetext", "45%");
  },
};

export const Phase: Story = {
  args: { variant: "phase", value: 0.2, label: "本组第 2 个字的进度" },
  play: async ({ canvasElement }) => {
    const bar = within(canvasElement).getByRole("progressbar");
    expect(parseFloat(getComputedStyle(bar).height)).toBe(6);
  },
};

export const Empty: Story = { args: { value: 0 } };

export const Full: Story = {
  args: { value: 1 },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("progressbar")).toHaveAttribute("value", "1");
  },
};

export const ClampedOutOfRange: Story = {
  args: { value: 1.4 },
  play: async ({ canvasElement }) => {
    // A caller mistake must not paint a bar wider than its track.
    await expect(within(canvasElement).getByRole("progressbar")).toHaveAttribute("value", "1");
  },
};
