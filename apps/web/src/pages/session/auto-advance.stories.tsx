import type { Meta, StoryObj } from "@storybook/tanstack-react";
import { useState } from "react";
import { expect, fireEvent, waitFor } from "storybook/test";
import { useAutoAdvance } from "../../lib/use-auto-advance.ts";

// A deterministic clock for the story harness. It injects the same
// setTimeout/clearTimeout/now trio the production hook uses, so the story can
// verify the real 3s / 8s / 900ms windows without waiting or fake global timers.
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

function Harness({ durationMs }: { durationMs: number }) {
  const [count, setCount] = useState(0);
  const [paused, setPaused] = useState(false);
  // Start only after the play function has the injected clock in place.
  const [started, setStarted] = useState(false);

  useAutoAdvance({
    key: "story-step",
    durationMs,
    enabled: started,
    paused,
    onAdvance: () => setCount((value) => value + 1),
    timers: clock,
  });

  return (
    <div>
      <span data-testid="count">{count}</span>
      <span data-testid="started">{String(started)}</span>
      <button type="button" data-testid="start" onClick={() => setStarted(true)}>
        开始计时
      </button>
      <button type="button" data-testid="brake" onClick={() => setPaused(true)}>
        等一下
      </button>
      <button type="button" data-testid="resume" onClick={() => setPaused(false)}>
        继续
      </button>
    </div>
  );
}

const meta = {
  title: "Pages/AutoAdvance",
  component: Harness,
  args: { durationMs: 3_000 },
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

async function start(canvasElement: HTMLElement): Promise<void> {
  await fireEvent.click(canvasElement.querySelector('[data-testid="start"]') as Element);
  expect(canvasElement.querySelector('[data-testid="started"]')?.textContent).toBe("true");
}

async function assertDuration(canvasElement: HTMLElement, durationMs: number): Promise<void> {
  await start(canvasElement);
  clock.advance(durationMs - 1);
  await Promise.resolve();
  expect(count(canvasElement)).toBe("0");
  clock.advance(1);
  await waitFor(() => expect(count(canvasElement)).toBe("1"));
}

export const ThreeSeconds: Story = {
  args: { durationMs: 3_000 },
  play: async ({ canvasElement }) => assertDuration(canvasElement, 3_000),
};

export const EightSeconds: Story = {
  args: { durationMs: 8_000 },
  play: async ({ canvasElement }) => assertDuration(canvasElement, 8_000),
};

export const NineHundredMilliseconds: Story = {
  args: { durationMs: 900 },
  play: async ({ canvasElement }) => assertDuration(canvasElement, 900),
};

export const BrakePausesAndResumes: Story = {
  args: { durationMs: 3_000 },
  play: async ({ canvasElement }) => {
    await start(canvasElement);
    clock.advance(1_000);
    // Voice "等一下" has been recognized: the timer pauses.
    await fireEvent.click(canvasElement.querySelector('[data-testid="brake"]') as Element);
    clock.advance(10_000);
    await Promise.resolve();
    expect(count(canvasElement)).toBe("0");

    // The learner acts again ("继续"): the remaining 2s are preserved, not
    // restarted at 3s.
    await fireEvent.click(canvasElement.querySelector('[data-testid="resume"]') as Element);
    clock.advance(1_999);
    await Promise.resolve();
    expect(count(canvasElement)).toBe("0");
    clock.advance(1);
    await waitFor(() => expect(count(canvasElement)).toBe("1"));
  },
};
