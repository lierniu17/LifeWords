import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { expect, within } from "storybook/test";
import { Banner } from "./Banner.tsx";

const meta = {
  title: "Basics/Banner",
  component: Banner,
  args: { message: "网络断了，正在等它回来" },
} satisfies Meta<typeof Banner>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Offline: Story = {
  play: async ({ canvasElement }) => {
    const banner = within(canvasElement).getByRole("status");
    expect(parseFloat(getComputedStyle(banner).minHeight)).toBe(48);
    await expect(banner).toHaveAttribute("aria-live", "polite");
    await expect(banner).toHaveAttribute("data-voice-cue", "网络断了，正在等它回来");
  },
};

export const Degraded: Story = {
  args: { variant: "degraded", message: "语音有点慢，我用缓存的话接着说" },
  play: async ({ canvasElement }) => {
    const banner = within(canvasElement).getByRole("status");
    expect(getComputedStyle(banner).backgroundColor).toBe("rgb(232, 240, 254)");
    expect(getComputedStyle(banner).color).toBe("rgb(8, 66, 160)");
  },
};
