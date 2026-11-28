import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { expect, fn, userEvent, within } from "storybook/test";
import { SessionSummaryGrid } from "./SessionSummaryGrid.tsx";

const ALL_WORDS = [
  "谁",
  "妈",
  "家",
  "接",
  "喂",
  "听",
  "说",
  "打",
  "电",
  "话",
  "通",
  "挂",
  "断",
  "时",
  "回",
];

const meta = {
  title: "Business/SessionSummaryGrid",
  component: SessionSummaryGrid,
  args: { words: ALL_WORDS },
} satisfies Meta<typeof SessionSummaryGrid>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllLitWords: Story = {
  args: { onReplay: fn() },
  play: async ({ canvasElement }) => {
    const section = within(canvasElement).getByRole("region", { name: "今天的全部点亮" });
    await expect(section).toHaveAttribute("data-count", "15");
    await expect(section).toHaveAttribute(
      "data-voice-cue",
      "今天点亮了 15 个字：谁、妈、家、接、喂、听、说、打、电、话、通、挂、断、时、回。想再听一遍，就说再听一遍，或者点右下角那个。",
    );

    const items = within(canvasElement).getAllByRole("listitem");
    await expect(items).toHaveLength(15);
    expect(canvasElement.querySelectorAll('[data-variant="lit"][data-size="lg"]')).toHaveLength(15);

    // Large cards are the visual weight difference from GroupEndCelebration.
    const first = within(canvasElement).getByRole("img", { name: "谁，已点亮" });
    expect(parseFloat(getComputedStyle(first).width)).toBe(96);
  },
};

// AC-20: no "where next" choice, no option control, no suggestion of a future
// session. The screen is a complete accounting of today.
export const NoNextTimeChoice: Story = {
  play: async ({ canvasElement }) => {
    expect(canvasElement.textContent).not.toMatch(/下次|下次去哪/);
    expect(within(canvasElement).queryByRole("button")).toBeNull();
    expect(within(canvasElement).queryByRole("combobox")).toBeNull();
    expect(within(canvasElement).queryByRole("listbox")).toBeNull();
  },
};

export const OneWord: Story = {
  args: { words: ["接"] },
};

// Wireframe S5: the recap's spoken review is opt-in; when the page wires it,
// "再听一遍" is the only control and still leaves no next-step choice.
export const ReplayRecap: Story = {
  args: { onReplay: fn() },
  play: async ({ canvasElement, args }) => {
    const replay = within(canvasElement).getByRole("button", { name: "再听一遍" });
    await expect(replay).toHaveAttribute("data-variant", "icon");
    expect(parseFloat(getComputedStyle(replay).width)).toBeGreaterThanOrEqual(64);
    await userEvent.click(replay);
    await expect(args.onReplay).toHaveBeenCalledTimes(1);

    expect(within(canvasElement).queryByRole("combobox")).toBeNull();
    expect(within(canvasElement).queryByRole("listbox")).toBeNull();
  },
};
