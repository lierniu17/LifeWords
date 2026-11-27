import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import { MicButton } from "./MicButton.tsx";

const meta = {
  title: "Composites/MicButton",
  component: MicButton,
  args: { onToggle: fn() },
} satisfies Meta<typeof MicButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {
  play: async ({ canvasElement, args }) => {
    const button = within(canvasElement).getByRole("button", { name: "开始跟读" });
    const style = getComputedStyle(button);
    expect(parseFloat(style.width)).toBe(80);
    expect(parseFloat(style.height)).toBe(80);
    expect(parseFloat(style.borderTopLeftRadius)).toBe(9999);
    await expect(button).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(button);
    await expect(args.onToggle).toHaveBeenCalledTimes(1);
  },
};

export const Listening: Story = {
  args: { listening: true },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole("button", { name: "停止录音" });
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(button).toHaveAttribute("data-state", "listening");
    await expect(button).toHaveAttribute("data-voice-cue", "正在听你跟读");
    // The listening ring adds a visible second signal beyond fill colour.
    expect(getComputedStyle(button).boxShadow).not.toBe("none");
  },
};

export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole("button"));
    await expect(args.onToggle).not.toHaveBeenCalled();
  },
};

function ToggleMic() {
  const [listening, setListening] = useState(false);
  return <MicButton listening={listening} onToggle={() => setListening((v) => !v)} />;
}

export const TogglesState: Story = {
  render: () => <ToggleMic />,
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole("button", { name: "开始跟读" });
    await userEvent.click(button);
    await expect(within(canvasElement).getByRole("button", { name: "停止录音" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  },
};
