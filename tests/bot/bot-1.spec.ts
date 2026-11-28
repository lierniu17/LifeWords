// BOT-1 — full four-group session by tap and microphone; silent recap times out.

import { expect, test } from "@playwright/test";
import {
  answerCorrect,
  clickMicOnce,
  completeGroup,
  completeWord,
  expectGroupEnd,
  expectGroupIntro,
  GROUPS,
  litGrid,
  options,
  passPriming,
  progressLabel,
  reset,
  SHOT,
  startGroup,
} from "./helpers.ts";

test("BOT-1 — full four-group session by tap and microphone, silent recap times out", async ({
  page,
  request,
}) => {
  await reset(request);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "今天学什么？" })).toBeVisible();

  // AC-1: the anonymous id survives a reload and no login surface exists.
  const firstId = await page.evaluate(() => localStorage.getItem("lifewords.learner_id.v1"));
  expect(firstId).toBeTruthy();
  await page.reload();
  await expect(page.getByRole("heading", { name: "今天学什么？" })).toBeVisible();
  const secondId = await page.evaluate(() => localStorage.getItem("lifewords.learner_id.v1"));
  expect(secondId).toBe(firstId);
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await expect(page.getByText("登录")).toHaveCount(0);

  await page.getByRole("button", { name: /打电话/ }).click();
  await expect(page.getByLabel("场景铺垫")).toBeVisible();
  await page.screenshot({ path: SHOT("BOT-1-01-priming") });

  await passPriming(page);

  // Group 1, word 1: assert the stages move in order and never skip.
  await expectGroupIntro(page, 1);
  await startGroup(page);
  expect(await progressLabel(page)).toContain("第 1 组 · 第 1/3 阶段 · 字 1/3");

  // The follow-along is driven by the real microphone button.
  await clickMicOnce(page);
  await options(page).waitFor({ state: "visible" });
  expect(await progressLabel(page)).toContain("第 1 组 · 第 2/3 阶段 · 字 1/3");
  await page.screenshot({ path: SHOT("BOT-1-02-text-priority") });

  await answerCorrect(page, GROUPS[0][0]);
  await answerCorrect(page, GROUPS[0][0]);
  await expect(page.getByTestId("real-interface")).toBeVisible();
  expect(await progressLabel(page)).toContain("第 1 组 · 第 3/3 阶段 · 字 1/3");
  await page.screenshot({ path: SHOT("BOT-1-03-listen-choice") });

  await answerCorrect(page, GROUPS[0][0]);
  await answerCorrect(page, GROUPS[0][0]);
  const wordComplete = page.getByText("这个字学完了");
  await wordComplete.waitFor({ state: "visible" });
  await wordComplete.waitFor({ state: "hidden" });

  // Remaining words: microphone for the follow-along, taps for verification.
  for (const word of GROUPS[0].slice(1)) await completeWord(page, word);

  // AC-14: lightweight group card, then automatic continuation (no tap).
  await expectGroupEnd(page, 1);
  await expect(page.getByLabel("第 1 组结束")).toHaveAttribute("data-auto-advance-ms", "2000");
  await page.screenshot({ path: SHOT("BOT-1-04-group-end") });
  await expectGroupIntro(page, 2);

  for (let group = 2; group <= 4; group += 1) {
    await startGroup(page);
    await completeGroup(page, GROUPS[group - 1]);
    await expectGroupEnd(page, group);
    if (group < 4) await expectGroupIntro(page, group + 1);
  }

  // AC-20: summary, every lit card, no "where next".
  await expect(page.getByRole("button", { name: "看看吧" })).toBeVisible();
  await page.getByRole("button", { name: "看看吧" }).click();
  const grid = litGrid(page);
  await expect(grid).toHaveAttribute("data-count", "15");
  await expect(grid.getByRole("button", { name: "再听一遍" })).toBeVisible();
  await page.screenshot({ path: SHOT("BOT-1-05-summary-grid") });

  // AC-21: stay silent at the recap; the 15s cap closes the session by itself.
  await page.getByRole("button", { name: "念一个试试" }).click();
  await expect(page.getByLabel("收尾复述")).toBeVisible();
  await page.screenshot({ path: SHOT("BOT-1-06-recap") });
  await expect(page.getByText("今天先到这儿")).toBeVisible({ timeout: 25_000 });
  await expect(litGrid(page)).toHaveAttribute("data-count", "15");
  await expect(page.getByText("下次")).toHaveCount(0);
  await page.screenshot({ path: SHOT("BOT-1-07-done") });
});
