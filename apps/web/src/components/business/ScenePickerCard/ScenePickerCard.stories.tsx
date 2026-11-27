import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { FiPhoneCall } from "react-icons/fi";
import { expect, fn, userEvent, within } from "storybook/test";
import { ScenePickerCard } from "./ScenePickerCard.tsx";

const meta = {
  title: "Business/ScenePickerCard",
  component: ScenePickerCard,
  args: {
    title: "打电话",
    description: "别人打来，怎么接",
    meta: "20 分钟，认 15 个字",
    icon: <FiPhoneCall />,
    iconLabel: "电话",
    onSelect: fn(),
  },
} satisfies Meta<typeof ScenePickerCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {
  play: async ({ canvasElement, args }) => {
    const card = within(canvasElement).getByRole("button", { name: /打电话/ });
    const style = getComputedStyle(card);
    expect(parseFloat(style.borderTopWidth)).toBe(2);
    expect(parseFloat(style.borderTopLeftRadius)).toBe(20);
    expect(card.getBoundingClientRect().height).toBeGreaterThanOrEqual(64);
    await expect(card).toHaveAttribute("data-voice-cue", "打电话，别人打来，怎么接");

    await userEvent.click(card);
    await expect(args.onSelect).toHaveBeenCalledTimes(1);
  },
};

export const Loading: Story = {
  args: { variant: "loading" },
  play: async ({ canvasElement, args }) => {
    const card = within(canvasElement).getByRole("button", { name: "正在加载场景" });
    await expect(card).toHaveAttribute("aria-busy", "true");
    await expect(card).toBeDisabled();
    await expect(within(canvasElement).getByRole("status")).toBeInTheDocument();

    await userEvent.click(card);
    await expect(args.onSelect).not.toHaveBeenCalled();
  },
};

export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: /打电话/ }));
    await expect(args.onSelect).not.toHaveBeenCalled();
  },
};
