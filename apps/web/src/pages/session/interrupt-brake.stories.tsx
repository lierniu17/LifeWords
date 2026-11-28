import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { useState } from "react";
import { expect, fireEvent, waitFor } from "storybook/test";
import { useAutoAdvance } from "../../lib/use-auto-advance.ts";
import { INTERRUPT_GRACE_MS, useInterruptBrake } from "../../lib/use-interrupt-brake.ts";

// The learner talks over the agent. The barge-in must stop playback AND hold
// the progression; the 2.5s grace then lets the classifier hear "等一下".
// This harness uses the real hooks with the same injectable clock.

class FakeClock {
  private current = 1_000_000;
  private nextId = 1;
  private pending: { id: number; at: number; fn: () => void }[] = [];

  now = (): number => this.current;

  setTimeout = (fn: () => void, ms: number): number => {
    const id = this.nextId;
    this.nextId += 1;
    this.pending.push({ id, at: this.current + ms, fn });
    return id;
  };

  clearTimeout = (handle: unknown): void => {
    this.pending = this.pending.filter((timer) => timer.id !== handle);
  };

  advance(ms: number): void {
    const target = this.current + ms;
    for (;;) {
      const due = this.pending.filter((timer) => timer.at <= target).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      this.pending = this.pending.filter((timer) => timer.id !== due.id);
      this.current = due.at;
      due.fn();
    }
    this.current = target;
  }
}

let clock = new FakeClock();

function Harness({ durationMs, graceMs }: { durationMs: number; graceMs: number }) {
  const [count, setCount] = useState(0);
  const [started, setStarted] = useState(false);
  const [sticky, setSticky] = useState(false);
  const brake = useInterruptBrake({ graceMs, timers: clock });

  useAutoAdvance({
    key: "interrupt-story",
    durationMs,
    enabled: started,
    paused: sticky || brake.voiceActive,
    onAdvance: () => setCount((value) => value + 1),
    timers: clock,
  });

  return (
    <div>
      <span data-testid="count">{count}</span>
      <span data-testid="started">{String(started)}</span>
      <span data-testid="post-interrupt">{String(brake.postInterrupt)}</span>
      <span data-testid="voice-active">{String(brake.voiceActive)}</span>
      <button type="button" data-testid="start" onClick={() => setStarted(true)}>
        开始计时
      </button>
      <button type="button" data-testid="barge" onClick={() => brake.onBargeIn()}>
        打断
      </button>
      <button
        type="button"
        data-testid="wait"
        onClick={() => {
          brake.onWait();
          setSticky(true);
        }}
      >
        等一下
      </button>
      <button type="button" data-testid="other" onClick={() => brake.onOther()}>
        别的
      </button>
    </div>
  );
}

const meta = {
  title: "Pages/InterruptBrake",
  component: Harness,
  args: { durationMs: 3_000, graceMs: INTERRUPT_GRACE_MS },
  render: (args) => {
    clock = new FakeClock();
    return <Harness {...args} />;
  },
} satisfies Meta<typeof Harness>;

export default meta;
type Story = StoryObj<typeof meta>;

function count(canvasElement: HTMLElement): string | null | undefined {
  return canvasElement.querySelector('[data-testid="count"]')?.textContent;
}

async function press(canvasElement: HTMLElement, testId: string): Promise<void> {
  await fireEvent.click(canvasElement.querySelector(`[data-testid="${testId}"]`) as Element);
}

async function start(canvasElement: HTMLElement): Promise<void> {
  await press(canvasElement, "start");
  expect(canvasElement.querySelector('[data-testid="started"]')?.textContent).toBe("true");
}

// "等一下" said while the agent is speaking: the 3s countdown must not advance
// after the interruption, and the sticky brake keeps it paused.
export const BargeInThenWait: Story = {
  play: async ({ canvasElement }) => {
    await start(canvasElement);
    clock.advance(1_000);
    await press(canvasElement, "barge");
    expect(canvasElement.querySelector('[data-testid="post-interrupt"]')?.textContent).toBe("true");
    // The learner says "等一下" inside the 2.5s grace.
    await press(canvasElement, "wait");

    clock.advance(3_000);
    await Promise.resolve();
    expect(count(canvasElement)).toBe("0");

    clock.advance(10_000);
    await Promise.resolve();
    expect(count(canvasElement)).toBe("0");
  },
};

// A different phrase: the grace expires after 2.5s and the countdown resumes
// with its REMAINING time (2s left of the original 3s; not restarted).
export const BargeInThenOther: Story = {
  play: async ({ canvasElement }) => {
    await start(canvasElement);
    clock.advance(1_000);
    await press(canvasElement, "barge");
    await press(canvasElement, "other");

    clock.advance(INTERRUPT_GRACE_MS);
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-testid="post-interrupt"]')?.textContent).toBe(
        "false",
      ),
    );
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-testid="voice-active"]')?.textContent).toBe(
        "false",
      ),
    );

    clock.advance(1_999);
    await Promise.resolve();
    expect(count(canvasElement)).toBe("0");
    clock.advance(1);
    await waitFor(() => expect(count(canvasElement)).toBe("1"));
  },
};

// Sanity: a countdown that is never interrupted still advances at its full
// duration, proving the harness clock and the hook wiring.
export const Uninterrupted: Story = {
  play: async ({ canvasElement }) => {
    await start(canvasElement);
    clock.advance(2_999);
    await Promise.resolve();
    expect(count(canvasElement)).toBe("0");
    clock.advance(1);
    await waitFor(() => expect(count(canvasElement)).toBe("1"));
  },
};
