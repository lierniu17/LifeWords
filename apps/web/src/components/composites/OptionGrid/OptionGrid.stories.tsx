import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { expect, fn, userEvent, within } from "storybook/test";
import { OptionGrid } from "./OptionGrid.tsx";

const FOUR = [{ value: "接" }, { value: "按" }, { value: "拉" }, { value: "衔" }];

const meta = {
  title: "Composites/OptionGrid",
  component: OptionGrid,
  args: { options: FOUR, onSelect: fn() },
} satisfies Meta<typeof OptionGrid>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FourOptions: Story = {
  play: async ({ canvasElement, args }) => {
    const grid = within(canvasElement).getByRole("group", { name: "候选字，4 个" });
    const style = getComputedStyle(grid);
    expect(style.gridTemplateColumns).toContain("repeat(2");
    expect(parseFloat(style.columnGap)).toBe(16);
    await expect(within(canvasElement).getAllByRole("button")).toHaveLength(4);

    await userEvent.click(within(canvasElement).getByRole("button", { name: "按" }));
    await expect(args.onSelect).toHaveBeenCalledWith("按");
  },
};

export const TwoOptionsFallbackLevel2: Story = {
  args: { options: [{ value: "接" }, { value: "按" }], fallbackLevel: 2 },
  play: async ({ canvasElement }) => {
    const grid = within(canvasElement).getByRole("group", { name: "候选字，2 个" });
    await expect(grid).toHaveAttribute("data-count", "2");
    await expect(grid).toHaveAttribute("data-fallback-level", "2");

    // Level 2 is structurally different: one row of two, not a 2x2 grid.
    const tiles = within(canvasElement).getAllByRole("button");
    await expect(tiles).toHaveLength(2);
    expect(tiles[0].offsetTop).toBe(tiles[1].offsetTop);
  },
};

export const WithSelection: Story = {
  args: {
    options: [
      { value: "接", state: "selected" },
      { value: "按" },
      { value: "拉" },
      { value: "衔" },
    ],
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("button", { name: "接" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  },
};

export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "接" }));
    await expect(args.onSelect).not.toHaveBeenCalled();
  },
};
