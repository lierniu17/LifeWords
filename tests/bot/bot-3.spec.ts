// BOT-3 — barge-in, hold-on phrase, STT outage, cached TTS line.

import { expect, test } from "@playwright/test";
import {
  answerCorrect,
  clickMicOnce,
  configureVoice,
  expectGroupIntro,
  passPriming,
  progressLabel,
  reset,
  SHOT,
  startGroup,
} from "./helpers.ts";

test("BOT-3 — barge-in, hold-on phrase, STT outage, cached TTS line", async ({ page, request }) => {
  await reset(request);
  await page.goto("/");
  // The playing window is deliberately short (~300ms once the fake microphone
  // is heard), so poll-based assertions can miss it. Record every transition
  // instead and judge the durations from the log.
  await page.evaluate(() => {
    const log: { value: string; at: number }[] = [];
    (window as unknown as { lifewordsAudioLog: typeof log }).lifewordsAudioLog = log;
    const observer = new MutationObserver(() => {
      const el = document.querySelector('[data-testid="audio-cue"]');
      const value = el?.getAttribute("data-audio-playing");
      if (!value) return;
      if (log[log.length - 1]?.value === value) return;
      log.push({ value, at: performance.now() });
    });
    observer.observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ["data-audio-playing"],
    });
  });

  await page.getByRole("button", { name: /打电话/ }).click();

  // AC-19: the priming line is interrupted by continuous voice >300ms and is
  // never restarted. The line is long (capped at 6s), so stopping in under 3s
  // is proof that the microphone — not the timer — ended it.
  await page.waitForFunction(
    () => {
      const log = (window as unknown as { lifewordsAudioLog: { value: string }[] })
        .lifewordsAudioLog;
      const firstTrue = log.findIndex((entry) => entry.value === "true");
      return firstTrue >= 0 && log.slice(firstTrue + 1).some((entry) => entry.value === "false");
    },
    undefined,
    { timeout: 15_000 },
  );
  const audioLog = await page.evaluate(
    () =>
      (window as unknown as { lifewordsAudioLog: { value: string; at: number }[] })
        .lifewordsAudioLog,
  );
  const firstTrue = audioLog.findIndex((entry) => entry.value === "true");
  const firstFalse = audioLog.findIndex(
    (entry, index) => index > firstTrue && entry.value === "false",
  );
  const interruptedAfter = audioLog[firstFalse].at - audioLog[firstTrue].at;
  console.log(`[BOT-3] barge-in stopped playback after ${Math.round(interruptedAfter)}ms`);
  expect(interruptedAfter).toBeGreaterThan(250);
  expect(interruptedAfter).toBeLessThan(3_000);
  await page.screenshot({ path: SHOT("BOT-3-01-interrupted") });

  // The unfinished line does not replay after the 300ms cooldown.
  await page.waitForTimeout(900);
  const afterCooldown = await page.evaluate(
    () => (window as unknown as { lifewordsAudioLog: { value: string }[] }).lifewordsAudioLog,
  );
  expect(afterCooldown.slice(firstFalse + 1).some((entry) => entry.value === "true")).toBe(false);

  await passPriming(page);
  await expectGroupIntro(page, 1);
  await startGroup(page);

  // AC-18: "hold on" keeps the floor; no evidence, no stage change.
  await configureVoice(request, { stt: { transcript: "等一下", confidence: 0.95 } });
  await clickMicOnce(page);
  await expect(page.getByTestId("brake-notice")).toHaveText("好，我等你");
  expect(await progressLabel(page)).toContain("第 1 组 · 第 1/3 阶段");
  await expect(page.getByRole("button", { name: "开始跟读" })).toBeVisible();
  await page.screenshot({ path: SHOT("BOT-3-02-hold-on") });

  // AC-25: an STT outage retries silently, then teaching continues without
  // evidence and without stranding the learner in icon_guided.
  await configureVoice(request, { stt: { failure: "always" } });
  await clickMicOnce(page);
  await expect(page.getByText("我们继续，慢慢来。")).toBeVisible();
  // The turn is posted when recording stops; poll the stored position rather
  // than racing the response.
  await expect
    .poll(async () => progressLabel(page), { timeout: 15_000 })
    .toContain("第 1 组 · 第 2/3 阶段 · 字 1/3");
  await page.screenshot({ path: SHOT("BOT-3-03-stt-outage") });
  // Reset the transcript to a normal answer as well as the outage flags: the
  // background listener must not keep hearing the earlier "等一下" and brake.
  await configureVoice(request, { stt: { transcript: "接" }, tts: { failure: "none" } });

  // Finish 谁 (the STT outage only ended its follow-along) so the next
  // follow-along starts on 妈.
  await answerCorrect(page, "谁");
  await answerCorrect(page, "谁");
  await page.getByTestId("real-interface").waitFor();
  await answerCorrect(page, "谁");
  await answerCorrect(page, "谁");
  const complete = page.getByText("这个字学完了");
  await complete.waitFor({ state: "visible" });
  await complete.waitFor({ state: "hidden" });

  // AC-25: live TTS is down, so the pre-synthesised transition line is used.
  await configureVoice(request, {
    stt: { transcript: "接", confidence: 0.95 },
    tts: { failure: "always" },
  });
  await clickMicOnce(page);
  await expect(page.getByText("我们继续，慢慢来。")).toBeVisible();
  await expect
    .poll(async () => progressLabel(page), { timeout: 15_000 })
    .toContain("第 1 组 · 第 2/3 阶段 · 字 2/3");
  await page.screenshot({ path: SHOT("BOT-3-04-cached-line") });
  await configureVoice(request, { tts: { failure: "none" } });
});
