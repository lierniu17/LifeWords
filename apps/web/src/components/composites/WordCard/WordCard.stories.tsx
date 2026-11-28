import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { expect, within } from "storybook/test";
import { WordCard } from "./WordCard.tsx";

const meta = {
  title: "Composites/WordCard",
  component: WordCard,
  args: { word: "接" },
} satisfies Meta<typeof WordCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const LitLarge: Story = {
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByRole("img", { name: "接，已点亮" });
    const style = getComputedStyle(card);
    expect(parseFloat(style.width)).toBe(96);
    expect(parseFloat(style.height)).toBe(128);
    expect(style.fontSize).toBe("32px");
    expect(parseFloat(style.borderTopWidth)).toBe(2);
    expect(parseFloat(style.borderTopLeftRadius)).toBe(12);
  },
};

export const Pending: Story = {
  args: { variant: "pending" },
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByRole("img", { name: "接，未点亮" });
    expect(getComputedStyle(card).color).toBe("rgb(122, 115, 106)");
  },
};

export const Medium: Story = {
  args: { size: "md" },
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByRole("img");
    const style = getComputedStyle(card);
    expect(parseFloat(style.width)).toBe(64);
    expect(parseFloat(style.height)).toBe(82);
    expect(style.fontSize).toBe("24px");
  },
};
