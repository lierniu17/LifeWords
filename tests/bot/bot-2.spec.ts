// BOT-2 — fallback rungs 1/2/3, struggling rollover, the group keeps going.

import { expect, test } from "@playwright/test";
import {
  clickMicOnce,
  completeGroup,
  expectGroupIntro,
  GROUPS,
  openScene,
  options,
  passPriming,
  progressLabel,
  readStoredSessionId,
  SHOT,
  startGroup,
} from "./helpers.ts";

test("BOT-2 — fallback rungs 1/2/3, struggling rollover, group continues", async ({
  page,
  request,
}) => {
  await openScene(page, request);
  await passPriming(page);

  await expectGroupIntro(page, 1);
  await startGroup(page);
  await completeGroup(page, GROUPS[0]);

  await expectGroupIntro(page, 2);
  await page.screenshot({ path: SHOT("BOT-2-00-group-two-intro") });
  await startGroup(page);

  // Group 2, word 1 (接). Verification is tap-driven in the phase-1 design, so
  // the three rungs are reached with wrong choices (AC-15/AC-16). The
  // low-confidence voice path named in the spec's precondition is unreachable
  // here; see the batch-5 report.
  await clickMicOnce(page);
  await options(page).waitFor({ state: "visible" });

  const target = "接";
  const wrongChoice = async (): Promise<string> => {
    const labels = await page
      .locator('fieldset[aria-label^="候选字"] button')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label") ?? ""));
    const wrong = labels.find((label) => label.length > 0 && label !== target);
    if (!wrong) throw new Error("no wrong candidate available");
    return wrong;
  };
  const clickWrong = async (): Promise<void> => {
    const wrong = await wrongChoice();
    await page.locator(`fieldset[aria-label^="候选字"] button[aria-label="${wrong}"]`).click();
  };

  // Rung 1: four candidates, hint strip appears.
  await clickWrong();
  await expect(page.locator('[role="status"][data-fallback-level="1"]')).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "我再念一遍" })).toBeVisible();
  await expect(options(page)).toHaveAttribute("data-count", "4");
  await page.screenshot({ path: SHOT("BOT-2-01-fallback-level-1") });

  // Rung 2: two candidates.
  await clickWrong();
  await expect(page.locator('[role="status"][data-fallback-level="2"]')).toBeVisible();
  await expect(options(page)).toHaveAttribute("data-count", "2");
  await page.screenshot({ path: SHOT("BOT-2-02-fallback-level-2") });

  // Rung 3: the icon returns, still two candidates.
  await clickWrong();
  await expect(page.locator('[role="status"][data-fallback-level="3"]')).toBeVisible();
  await expect(options(page)).toHaveAttribute("data-count", "2");
  await expect(page.getByRole("img", { name: target })).toBeVisible();
  await page.screenshot({ path: SHOT("BOT-2-03-fallback-level-3") });

  // Rung 3 fails: the word is marked struggling and the group moves on.
  await clickWrong();
  await expect(page.getByText("这个字不好认")).toBeVisible();
  await expect(page.getByText("记为挣扎字，继续往下走。")).toBeVisible();
  await page.screenshot({ path: SHOT("BOT-2-04-struggling") });
  // The struggling pane is a 900ms auto-advance, not a tap.
  await page.getByText("这个字不好认").waitFor({ state: "hidden", timeout: 15_000 });

  await expect(page.getByRole("button", { name: "开始跟读" })).toBeVisible({
    timeout: 20_000,
  });
  expect(await progressLabel(page)).toContain("第 2 组 · 第 1/3 阶段 · 字 2/4");

  const sessionId = await readStoredSessionId(page);
  const progressRes = await request.get(`/api/sessions/${sessionId}/progress`);
  expect(progressRes.status()).toBe(200);
  const stored = (await progressRes.json()) as {
    progress: { group_index: number; word_index: number; stage: string };
    struggling_words: string[];
  };
  expect(stored.struggling_words).toContain(target);
  expect(stored.progress).toMatchObject({ group_index: 2, word_index: 1, stage: "icon_guided" });
});
