import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { expect, within } from "storybook/test";
import { SceneBackground } from "./SceneBackground.tsx";

const meta = {
  title: "Composites/SceneBackground",
  component: SceneBackground,
} satisfies Meta<typeof SceneBackground>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Active: Story = {
  play: async ({ canvasElement }) => {
    const region = within(canvasElement).getByRole("region", { name: "来电界面：妈妈来电" });
    const style = getComputedStyle(region);

    expect(parseFloat(style.borderTopWidth)).toBe(2);
    expect(parseFloat(style.borderTopLeftRadius)).toBe(28);
    expect(parseFloat(style.maxWidth)).toBe(390);
    expect(parseFloat(getComputedStyle(within(canvasElement).getByTestId("avatar")).opacity)).toBe(
      1,
    );
    await expect(region).toHaveAttribute("data-voice-cue", "妈妈来电");
  },
};

export const Dimmed: Story = {
  args: { variant: "dimmed" },
  play: async ({ canvasElement }) => {
    // While a card has focus the scene collapses to one row so the answer
    // tiles fit a 390×844 screen: the avatar recedes, the call shapes go, and
    // the caller name stays readable. The state is announced (AC-UI-7), never
    // printed — "画面已淡出" is developer language a learner cannot use.
    const avatar = within(canvasElement).getByTestId("avatar");
    expect(parseFloat(getComputedStyle(avatar).opacity)).toBe(0.4);
    expect(avatar.getBoundingClientRect().height).toBe(48);
    expect(within(canvasElement).queryByTestId("call-controls")).toBeNull();
    expect(within(canvasElement).queryByText("画面已淡出")).toBeNull();
    await expect(within(canvasElement).getByText("来电")).toBeInTheDocument();
    const region = within(canvasElement).getByRole("region");
    await expect(region).toHaveAttribute("data-voice-cue", "妈妈来电，画面已淡出");
  },
};

export const WithProgressSlot: Story = {
  args: {
    headerSlot: <div data-testid="progress-slot">第 1 组学习进度</div>,
  },
  play: async ({ canvasElement }) => {
    // AC-UI-1 layer order: the slot sits after the status bar and before the
    // call content, so the page can put the thin progress bar in layer two
    // without duplicating the status bar.
    const slot = within(canvasElement).getByTestId("progress-slot");
    const avatar = within(canvasElement).getByTestId("avatar");
    expect(slot.compareDocumentPosition(avatar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  },
};

export const LongCallerName: Story = {
  args: { callerName: "二姨妈家的表哥" },
  play: async ({ canvasElement }) => {
    const name = within(canvasElement).getByText("二姨妈家的表哥");
    // DESIGN.md §4: one line, ellipsis — wrapping would push the call controls
    // off screen.
    const style = getComputedStyle(name);
    expect(style.whiteSpace).toBe("nowrap");
    expect(style.textOverflow).toBe("ellipsis");
  },
};
