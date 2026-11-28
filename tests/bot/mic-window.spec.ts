// The microphone window — the indicator proxy on the real stack.
//
// The headless browser has no OS mic LED, so the test instruments the fake
// device: every track returned by getUserMedia is recorded, and `stop()` on
// each track is counted. A live track is the indicator-on state; all tracks
// ended is the indicator-off state. That is the same signal the OS uses.
//
// The expected lifecycle:
//   static group/teaching waiting for the learner  → no live track
//   agent speech + countdown                        → live, and no stop at the
//                                                     speech→countdown handoff
//   countdown ends, next prompt ends, learner waits → all tracks stopped

import { expect, type Page, test } from "@playwright/test";
import { expectGroupIntro, openScene, passPriming, startGroup } from "./helpers.ts";

interface MicDebug {
  gets: number;
  tracks: MediaStreamTrack[];
  stops: number[];
}

async function installMicProbe(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const debug: MicDebug = { gets: 0, tracks: [], stops: [] };
    (window as unknown as { __mic: MicDebug }).__mic = debug;
    (window as unknown as { __micLive: () => number }).__micLive = () =>
      debug.tracks.filter((track) => track.readyState === "live").length;

    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (...args: Parameters<typeof original>) => {
      debug.gets += 1;
      const stream = await original(...args);
      for (const track of stream.getAudioTracks()) {
        debug.tracks.push(track);
        const stop = track.stop.bind(track);
        track.stop = () => {
          debug.stops.push(performance.now());
          stop();
        };
      }
      return stream;
    };
  });
}

function live(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { __micLive: () => number }).__micLive());
}

function stopCount(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { __mic: MicDebug }).__mic.stops.length);
}

async function audioPlaying(page: Page): Promise<boolean> {
  return page.evaluate(
    () =>
      document.querySelector('[data-testid="audio-cue"]')?.getAttribute("data-audio-playing") ===
      "true",
  );
}

test.describe.configure({ mode: "serial" });

test("mic opens only while the agent speaks or a countdown runs", async ({ page, request }) => {
  await installMicProbe(page);
  await openScene(page, request);
  await passPriming(page);

  // Group intro: the spoken line is playing and its 3s countdown follows.
  await expectGroupIntro(page, 1);
  await expect.poll(() => live(page), { timeout: 10_000 }).toBeGreaterThan(0);

  await startGroup(page);
  // Teaching prompt + the 8s repeat countdown. The prompt may already be over,
  // so wait for its end explicitly and assert the mic survived the handoff.
  await expect.poll(() => live(page), { timeout: 10_000 }).toBeGreaterThan(0);
  const stopsDuringSpeech = await stopCount(page);
  await expect.poll(() => audioPlaying(page), { timeout: 10_000 }).toBe(false);
  const stopsAtHandoff = await stopCount(page);
  expect(stopsAtHandoff).toBe(stopsDuringSpeech);
  await expect.poll(() => live(page), { timeout: 5_000 }).toBeGreaterThan(0);

  // Let the 8s silence countdown run out without touching the mic. The stage
  // moves to text_priority by itself; its prompt then plays and ends.
  await expect(page.getByText("听一听，是哪一个。")).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => audioPlaying(page), { timeout: 10_000 }).toBe(false);
  await expect.poll(() => live(page), { timeout: 10_000 }).toBe(0);

  // The release is real: the shared track was stopped, not just the analyser.
  const stopsAfterWait = await stopCount(page);
  expect(stopsAfterWait).toBeGreaterThan(stopsAtHandoff);
  await expect(page.locator('progress[data-variant="group"]')).toHaveAttribute(
    "aria-label",
    /第 2\/3 阶段/,
  );
});
