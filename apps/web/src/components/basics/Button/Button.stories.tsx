import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { FiArrowRight } from "react-icons/fi";
import { expect, fn, userEvent, within } from "storybook/test";
import { Button } from "./Button.tsx";

const meta = {
  title: "Basics/Button",
  component: Button,
  args: { children: "开始", onClick: fn() },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Primary: Story = {};

export const Secondary: Story = { args: { variant: "secondary", children: "先看看" } };

export const Ghost: Story = { args: { variant: "ghost", children: "直接结束" } };

export const Large: Story = {
  args: { size: "lg", fullWidth: true },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole("button");
    const style = getComputedStyle(button);

    // AC-UI-4: every clickable target is at least 64px tall.
    expect(parseFloat(style.height)).toBeGreaterThanOrEqual(64);
    // AC-UI-2 / AC-UI-5: 20px body, 1.7 line-height, 2px border, 12px radius.
    expect(style.fontSize).toBe("20px");
    expect(parseFloat(style.lineHeight)).toBeCloseTo(34, 1);
    expect(parseFloat(style.borderTopWidth)).toBe(2);
    expect(parseFloat(style.borderTopLeftRadius)).toBe(12);
  },
};

export const Medium: Story = {
  play: async ({ canvasElement }) => {
    const style = getComputedStyle(within(canvasElement).getByRole("button"));
    expect(parseFloat(style.height)).toBeGreaterThanOrEqual(64);
    expect(style.fontSize).toBe("18px");
    expect(parseFloat(style.lineHeight)).toBeCloseTo(30.6, 1);
  },
};

export const WithIcon: Story = {
  args: { icon: <FiArrowRight />, children: "下一步" },
};

export const ClickAndKeyboard: Story = {
  play: async ({ canvasElement, args }) => {
    const button = within(canvasElement).getByRole("button", { name: "开始" });

    await userEvent.click(button);
    await expect(args.onClick).toHaveBeenCalledTimes(1);

    // Keyboard activation is free because this is a real <button>; the test
    // guards against someone replacing it with a styled div later.
    button.focus();
    await expect(button).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(args.onClick).toHaveBeenCalledTimes(2);
  },
};

export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvasElement, args }) => {
    const button = within(canvasElement).getByRole("button");

    await expect(button).toBeDisabled();
    await userEvent.click(button);
    await expect(args.onClick).not.toHaveBeenCalled();

    // Disabled is not only a lighter colour: the state must be in the tree.
    const style = getComputedStyle(button);
    expect(style.backgroundColor).toBe("rgb(226, 220, 211)");
  },
};

export const FullWidthPrimary: Story = {
  args: { fullWidth: true, size: "lg", children: "准备" },
};
