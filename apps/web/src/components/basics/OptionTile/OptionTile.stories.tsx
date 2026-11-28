import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { expect, fn, userEvent, within } from "storybook/test";
import { OptionTile } from "./OptionTile.tsx";

const meta = {
  title: "Basics/OptionTile",
  component: OptionTile,
  args: { children: "接", onClick: fn() },
} satisfies Meta<typeof OptionTile>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const tile = within(canvasElement).getByRole("button", { name: "接" });
    const style = getComputedStyle(tile);

    expect(parseFloat(style.width)).toBe(136);
    expect(parseFloat(style.height)).toBe(136);
    expect(style.fontSize).toBe("64px");
    expect(parseFloat(style.borderTopWidth)).toBe(2);
    expect(parseFloat(style.borderTopLeftRadius)).toBe(20);
  },
};

export const Selected: Story = {
  args: { state: "selected" },
  play: async ({ canvasElement }) => {
    const tile = within(canvasElement).getByRole("button", { name: "接" });
    await expect(tile).toHaveAttribute("aria-pressed", "true");
    expect(getComputedStyle(tile).backgroundColor).toBe("rgb(232, 240, 254)");
    await expect(within(canvasElement).getByText("已选中：接")).toBeInTheDocument();
  },
};

export const Narrowed: Story = { args: { state: "narrowed" } };

export const AnsweredCorrect: Story = {
  args: { state: "answered-correct" },
  play: async ({ canvasElement }) => {
    const tile = within(canvasElement).getByRole("button", { name: "接" });
    expect(getComputedStyle(tile).backgroundColor).toBe("rgb(230, 244, 234)");
    await expect(within(canvasElement).getByText("接，选对了")).toBeInTheDocument();
  },
};

export const Medium: Story = {
  args: { size: "md" },
  play: async ({ canvasElement }) => {
    const tile = within(canvasElement).getByRole("button", { name: "接" });
    const style = getComputedStyle(tile);
    expect(parseFloat(style.height)).toBe(96);
    expect(style.fontSize).toBe("32px");
  },
};

export const Click: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "接" }));
    await expect(args.onClick).toHaveBeenCalledTimes(1);
  },
};

export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "接" }));
    await expect(args.onClick).not.toHaveBeenCalled();
  },
};

// AC-UI-6 at the component level: two tiles + the 16px gap fit inside 320px.
// The 136px width is capped by the viewport expression, so at a real 320px
// viewport the tile becomes 128px; the cap cannot be exercised by a wide test
// viewport and is checked manually (and by BOT-1 in batch 5).
export const Narrow320: Story = {
  render: () => (
    <div data-testid="narrow" style={{ width: 320 }}>
      <div className="flex gap-sm">
        <OptionTile>接</OptionTile>
        <OptionTile>按</OptionTile>
      </div>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const wrapper = within(canvasElement).getByTestId("narrow");
    expect(wrapper.scrollWidth).toBeLessThanOrEqual(wrapper.clientWidth);
    const tile = within(wrapper).getAllByRole("button")[0] as HTMLElement;
    expect(parseFloat(getComputedStyle(tile).width)).toBe(136);
  },
};
