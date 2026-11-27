import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { expect, within } from "storybook/test";
import { Skeleton } from "./Skeleton.tsx";

const meta = {
  title: "Basics/Skeleton",
  component: Skeleton,
  args: { label: "正在加载场景" },
} satisfies Meta<typeof Skeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const region = within(canvasElement).getByRole("status");
    await expect(region).toHaveAttribute("aria-busy", "true");
    await expect(region).toHaveAttribute("aria-label", "正在加载场景");

    const bar = within(canvasElement).getByTestId("skeleton-bar");
    expect(getComputedStyle(bar).backgroundColor).toBe("rgb(226, 220, 211)");
    expect(parseFloat(getComputedStyle(bar).borderTopLeftRadius)).toBe(12);
  },
};

export const ThreeLines: Story = {
  args: { lines: 3, height: 20 },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByTestId("skeleton-bar")).toHaveLength(3);
  },
};

export const CardShape: Story = {
  args: { lines: 2, height: 64, label: "正在加载字卡" },
};
