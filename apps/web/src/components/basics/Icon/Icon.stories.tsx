import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { FiPhoneIncoming } from "react-icons/fi";
import { expect, within } from "storybook/test";
import { Icon } from "./Icon.tsx";

const meta = {
  title: "Basics/Icon",
  component: Icon,
  args: { label: "来电", children: <FiPhoneIncoming /> },
} satisfies Meta<typeof Icon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Meaningful32: Story = {
  play: async ({ canvasElement }) => {
    const icon = within(canvasElement).getByRole("img", { name: "来电" });
    const style = getComputedStyle(icon);
    expect(parseFloat(style.width)).toBe(32);
    expect(parseFloat(style.height)).toBe(32);

    const svg = icon.querySelector("svg");
    expect(svg).not.toBeNull();
    // DESIGN.md: line icons carry a 2.5px stroke, not the library's 2px.
    expect(getComputedStyle(svg as SVGElement).strokeWidth).toBe("2.5px");
  },
};

export const Meaningful48: Story = {
  args: { size: 48 },
  play: async ({ canvasElement }) => {
    const icon = within(canvasElement).getByRole("img", { name: "来电" });
    expect(parseFloat(getComputedStyle(icon).width)).toBe(48);
  },
};

export const Decorative: Story = {
  args: { decorative: true, label: undefined },
  play: async ({ canvasElement }) => {
    const icon = canvasElement.querySelector("[data-size]");
    expect(icon).not.toBeNull();
    // A decorative glyph must not add noise to the accessibility tree.
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(within(canvasElement).queryByRole("img")).toBeNull();
  },
};
