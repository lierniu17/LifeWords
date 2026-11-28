import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { expect, fn, waitFor, within } from "storybook/test";
import { SessionSummaryGrid } from "../SessionSummaryGrid/SessionSummaryGrid.tsx";
import { GroupEndCelebration } from "./GroupEndCelebration.tsx";

const meta = {
  title: "Business/GroupEndCelebration",
  component: GroupEndCelebration,
  args: { groupIndex: 1, words: ["谁", "妈", "家"], onContinue: fn() },
} satisfies Meta<typeof GroupEndCelebration>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const panel = within(canvasElement).getByRole("region", { name: "第 1 组结束" });
    expect(getComputedStyle(panel).backgroundColor).toBe("rgb(251, 248, 243)");
    // DESIGN.md: 2000ms on screen, then continue without a tap.
    await expect(panel).toHaveAttribute("data-auto-advance-ms", "2000");
    await expect(within(canvasElement).getByTestId("auto-continue")).toHaveTextContent("马上继续…");

    // Lightweight: no button at all, small cards, one sentence.
    expect(within(canvasElement).queryByRole("button")).toBeNull();
    expect(canvasElement.querySelectorAll('[data-size="md"][data-variant="lit"]')).toHaveLength(3);
  },
};

export const AutoAdvance: Story = {
  args: { autoAdvanceMs: 100 },
  play: async ({ args }) => {
    await waitFor(() => expect(args.onContinue).toHaveBeenCalledTimes(1), { timeout: 1500 });
  },
};

// The session stage owns this clock so the spoken brake can pause it; the
// component must not fire a second, un-pausable timer of its own.
export const ExternalTimer: Story = {
  args: { autoAdvanceMs: 100, externalTimer: true },
  play: async ({ args }) => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(args.onContinue).not.toHaveBeenCalled();
  },
};

// AC-14: the group-end confirmation must read as clearly lighter than the full
// session recap. The comparison is structural: md vs lg cards, no heading/CTA,
// and a layout-coloured panel rather than the full white page.
export const ComparedToFullSummary: Story = {
  render: () => (
    <div className="flex flex-col gap-lg">
      <div data-testid="group-end">
        <GroupEndCelebration groupIndex={1} words={["谁", "妈", "家"]} autoAdvanceMs={0} />
      </div>
      <div data-testid="full-summary">
        <SessionSummaryGrid
          words={[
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
          ]}
        />
      </div>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const groupEnd = within(canvasElement).getByTestId("group-end");
    const full = within(canvasElement).getByTestId("full-summary");

    expect(groupEnd.querySelectorAll('[data-size="md"]')).toHaveLength(3);
    expect(groupEnd.querySelectorAll('[data-size="lg"]')).toHaveLength(0);
    expect(full.querySelectorAll('[data-size="lg"]')).toHaveLength(15);

    expect(within(groupEnd).queryByRole("button")).toBeNull();
    expect(within(full).queryByRole("button")).toBeNull();
    // Only the full recap has the summary heading.
    expect(within(full).getByRole("heading", { name: "今天的字都在这里了" })).toBeInTheDocument();
    expect(within(groupEnd).queryByRole("heading")).toBeNull();
  },
};
