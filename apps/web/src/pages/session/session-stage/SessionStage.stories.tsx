import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { expect, fn, within } from "storybook/test";
import { initialState } from "../../../lib/session-engine-types.ts";
import { SessionStage } from "./SessionStage.tsx";

const baseArgs = {
  listening: false,
  voiceError: null,
  audioPlaying: false,
  onManualAdvance: fn(),
  onRepeatToggle: fn(),
  onSelect: fn(),
  onVoiceConfirm: fn(),
  onContinueAfterGroup: fn(),
  onResume: fn(),
  onFatigue: fn(),
};

const baseState = {
  ...initialState(1_700_000_000_000),
  sessionId: "story-session",
  sceneId: "phone_call_incoming",
  startedAt: 1_700_000_000_000,
};

const meta = {
  title: "Pages/SessionStage",
  component: SessionStage,
  args: { ...baseArgs, state: baseState },
} satisfies Meta<typeof SessionStage>;

export default meta;
type Story = StoryObj<typeof meta>;

const CONFIRM_LABELS = ["准备好了", "开始", "我念好了", "接着认", "看下一个字"];

function expectNoTextConfirmation(canvasElement: HTMLElement): void {
  for (const label of CONFIRM_LABELS) {
    expect(
      within(canvasElement).queryByRole("button", { name: label }),
      `text confirmation "${label}" must be gone`,
    ).toBeNull();
  }
}

export const Priming: Story = {
  args: {
    state: { ...baseState, phase: "priming" },
    primingNotice: "不着急，我们慢慢来",
    brakeNotice: "好，我等你",
  },
  play: async ({ canvasElement }) => {
    expectNoTextConfirmation(canvasElement);
    await expect(within(canvasElement).getByText("不着急，我们慢慢来")).toBeVisible();
    const brake = within(canvasElement).getByTestId("brake-notice");
    await expect(brake).toHaveTextContent("好，我等你");
    // A static state, never a countdown.
    expect(brake.textContent).not.toMatch(/\d/);
  },
};

export const GroupIntro: Story = {
  args: {
    state: { ...baseState, phase: "group_intro", groupIndex: 1, stage: "icon_guided" },
  },
  play: async ({ canvasElement }) => {
    expectNoTextConfirmation(canvasElement);
    await expect(within(canvasElement).getByRole("button", { name: "累了，先到这" })).toBeVisible();
  },
};

export const Repeat: Story = {
  args: {
    state: {
      ...baseState,
      phase: "teaching",
      groupIndex: 2,
      wordIndex: 0,
      stage: "icon_guided",
      view: "main",
    },
    showManualAdvance: true,
  },
  play: async ({ canvasElement }) => {
    expectNoTextConfirmation(canvasElement);
    await expect(within(canvasElement).getByRole("button", { name: "开始跟读" })).toBeVisible();
    await expect(within(canvasElement).getByRole("button", { name: "我自己来" })).toBeVisible();
    await expect(within(canvasElement).getByRole("button", { name: "累了，先到这" })).toBeVisible();
  },
};

export const WordComplete: Story = {
  args: {
    state: {
      ...baseState,
      phase: "teaching",
      groupIndex: 2,
      wordIndex: 0,
      stage: "real_interface",
      view: "word_complete",
      litWords: ["接"],
    },
  },
  play: async ({ canvasElement }) => {
    expectNoTextConfirmation(canvasElement);
    await expect(within(canvasElement).getByText("这个字学完了")).toBeVisible();
  },
};
