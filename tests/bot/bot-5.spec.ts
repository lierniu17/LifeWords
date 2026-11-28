// BOT-5 — 20-minute wrap-up finishes the unit; spoken fatigue ends at once.

import { expect, test } from "@playwright/test";
import {
  answerCorrect,
  clickMicOnce,
  completeGroup,
  configureVoice,
  expectGroupIntro,
  GROUPS,
  litGrid,
  openScene,
  options,
  passPriming,
  progressLabel,
  reset,
  SHOT,
  startGroup,
} from "./helpers.ts";

test("BOT-5 — 20-minute wrap-up finishes the unit; spoken fatigue ends at once", async ({
  page,
  request,
}) => {
  // Jump the page clock without pausing real timers: only the wrap-up check
  // reads Date.now, and the feedback dwell timers must keep running normally.
  await page.addInitScript(() => {
    const realNow = Date.now.bind(Date);
    (window as unknown as { lifewordsOffset: number }).lifewordsOffset = 0;
    Date.now = () => realNow() + (window as unknown as { lifewordsOffset: number }).lifewordsOffset;
  });

  await openScene(page, request);
  await passPriming(page);

  await expectGroupIntro(page, 1);
  await startGroup(page);
  await completeGroup(page, GROUPS[0]);
  await expectGroupIntro(page, 2);
  await startGroup(page);
  await completeGroup(page, GROUPS[1]);

  await expectGroupIntro(page, 3);
  await startGroup(page);
  await clickMicOnce(page);
  await options(page).waitFor({ state: "visible" });
  expect(await progressLabel(page)).toContain("第 3 组 · 第 2/3 阶段 · 字 1/4");

  // Reach the cap in the middle of a unit.
  await page.evaluate(() => {
    (window as unknown as { lifewordsOffset: number }).lifewordsOffset = 20 * 60 * 1000;
  });
  await page.waitForTimeout(1_500);
  expect(await progressLabel(page)).toContain("第 3 组 · 第 2/3 阶段 · 字 1/4");
  await expect(options(page)).toBeVisible();
  await page.screenshot({ path: SHOT("BOT-5-01-time-limit-mid-unit") });

  // AC-22: finish the current unit, then the summary starts by itself.
  await answerCorrect(page, "打");
  await answerCorrect(page, "打");
  await page.getByTestId("real-interface").waitFor();
  await answerCorrect(page, "打");
  await answerCorrect(page, "打");

  // Word-complete auto-continues after 900ms; wrapUpRequested then sends the
  // learner straight to the summary.
  await expect(page.getByRole("button", { name: "看看吧" })).toBeVisible({
    timeout: 20_000,
  });
  await page.getByRole("button", { name: "看看吧" }).click();
  const grid = litGrid(page);
  const lit = Number(await grid.getAttribute("data-count"));
  expect(lit).toBeGreaterThan(0);
  await expect(page.getByText("下次")).toHaveCount(0);
  await page.screenshot({ path: SHOT("BOT-5-02-time-limit-summary") });

  // Second run: spoken "累了" ends immediately, with no follow-up question.
  await reset(request);
  await page.evaluate(() => localStorage.clear());
  await page.goto("/");
  await page.getByRole("button", { name: /打电话/ }).click();
  await passPriming(page);
  await expectGroupIntro(page, 1);
  await startGroup(page);
  await completeGroup(page, GROUPS[0]);
  await expectGroupIntro(page, 2);
  await startGroup(page);

  await configureVoice(request, { stt: { transcript: "累了", confidence: 0.95 } });
  const endResponse = page.waitForResponse(
    (res) => res.url().includes("/end") && res.request().method() === "POST",
  );
  await clickMicOnce(page);
  await expect(page.getByRole("button", { name: "看看吧" })).toBeVisible();
  const ended = (await (await endResponse).json()) as {
    user_choice: string;
    words_mastered: string[];
  };
  expect(ended.user_choice).toBe("ended_early");
  expect(ended.words_mastered).toEqual([]);
  await expect(page.getByText("下次")).toHaveCount(0);
  await expect(page.getByText("确定")).toHaveCount(0);
  await page.getByRole("button", { name: "看看吧" }).click();
  const fatigueGrid = litGrid(page);
  expect(Number(await fatigueGrid.getAttribute("data-count"))).toBeGreaterThan(0);
  await page.screenshot({ path: SHOT("BOT-5-03-spoken-fatigue-summary") });
});
