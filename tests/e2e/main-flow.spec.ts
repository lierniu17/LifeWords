// ⑤b — the minimal main-path regression.
//
// The spec asks for one fast case that answers "did a later change break the
// session?". It deliberately does not walk every stage of every word: it picks
// the scene, waits out priming, completes the first group through the real
// routes, ends the session, and asserts that the summary contains lit cards.
//
// There are no text confirmation buttons to tap: priming, group intro, the
// repeat turn and word-complete all advance on their own. The regression still
// uses the real microphone for the repeat and the real candidate tiles for
// verification; only the fake audio device differs from production.

import { expect, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });

const WORDS = ["谁", "妈", "家"];

test("select scene → prime → finish a group → summary has lit cards", async ({ page, request }) => {
  test.setTimeout(120_000);

  // Every spec starts from an empty database; the route only exists on the E2E
  // stack (see tests/e2e/boot.ts).
  const reset = await request.post("/api/test/reset");
  expect(reset.status()).toBe(204);

  await page.goto("/");

  // Scene select: no login surface, one card.
  await expect(page.getByRole("heading", { name: "今天学什么？" })).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await page.getByRole("button", { name: /打电话/ }).click();

  // Priming: the card is present; the speech + familiarity probe then open
  // group 1 after their own 3s window (AC-3 ordering, not a fixed sleep here).
  await expect(page.getByLabel("场景铺垫")).toBeVisible();
  await expect(page.getByLabel("第 1 组开场")).toBeVisible({ timeout: 30_000 });

  // Group 1 intro auto-starts; the microphone button is the teaching signal.
  await page
    .getByRole("button", { name: "开始跟读" })
    .waitFor({ state: "visible", timeout: 20_000 });

  for (const word of WORDS) {
    // Repeat is microphone-only. The result advances immediately; the 8s
    // silence window is the no-input path.
    await page.getByRole("button", { name: "开始跟读" }).click();
    await page.waitForTimeout(900);
    await page.getByRole("button", { name: "停止录音" }).click();
    await page
      .locator('fieldset[aria-label^="候选字"]')
      .waitFor({ state: "visible", timeout: 20_000 });

    for (const stage of ["text_priority", "real_interface"] as const) {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        await page.getByRole("button", { name: word, exact: true }).click();
        // Most attempts dwell on the feedback card; the word's final attempt
        // goes straight to the word-complete card.
        const feedback = page.locator('[data-variant="feedback"]');
        await Promise.race([
          feedback.waitFor({ state: "visible", timeout: 10_000 }).catch(() => undefined),
          page
            .getByText("这个字学完了")
            .waitFor({ state: "visible", timeout: 10_000 })
            .catch(() => undefined),
        ]);
        await feedback.waitFor({ state: "hidden", timeout: 10_000 }).catch(() => undefined);
      }
      if (stage === "text_priority") {
        await expect(page.getByTestId("real-interface")).toBeVisible();
      }
    }

    // Word-complete is a 900ms pane, not a button.
    const complete = page.getByText("这个字学完了");
    await complete.waitFor({ state: "visible" });
    await complete.waitFor({ state: "hidden" });
  }

  // AC-14: the group-end confirmation is lightweight and advances by itself.
  const groupEnd = page.getByLabel("第 1 组结束");
  await expect(groupEnd).toBeVisible();
  await expect(groupEnd.getByTestId("auto-continue")).toBeVisible();

  // Group 2 opens on its own; end there with the retained fatigue icon. The
  // learner's lit set must already include the first group.
  await expect(page.getByLabel("第 2 组开场")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "累了，先到这" }).click();

  await expect(page.getByRole("button", { name: "看看吧" })).toBeVisible();
  await page.getByRole("button", { name: "看看吧" }).click();

  // The outer summary panel and the grid both carry this aria-label; the grid
  // is the one with the count and the lit cards.
  const summary = page.locator('section[aria-label="今天的全部点亮"][data-count]');
  await expect(summary).toBeVisible();
  await expect(summary).toHaveAttribute("data-count", String(WORDS.length));
  await expect(summary.locator('[data-variant="lit"]')).toHaveCount(WORDS.length);
  await expect(page.getByText("下次")).toHaveCount(0);
});
