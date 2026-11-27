// ⑤b — the minimal main-path regression.
//
// The spec asks for one fast case that answers "did a later change break the
// session?". It deliberately does not walk every stage of every word: it picks
// the scene, waits out priming, completes the first group through the real
// routes, ends the session, and asserts that the summary contains lit cards.
//
// Voice is not exercised here (BOT-1..5 own that against the fake microphone).
// Tapping plus the "我念好了" repeat confirmation are the same production paths
// the UI uses; there is no test-only shortcut.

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

  // Priming: the card is present, and "准备好了" stays disabled until the
  // priming line has finished (AC-3 ordering, not a fixed sleep).
  await expect(page.getByLabel("场景铺垫")).toBeVisible();
  const ready = page.getByRole("button", { name: "准备好了" });
  await expect(ready).toBeEnabled({ timeout: 20_000 });
  await ready.click();

  // Group 1 intro, then the three words.
  await page.getByRole("button", { name: "开始" }).click();

  for (const word of WORDS) {
    await page.getByRole("button", { name: "我念好了" }).click();

    for (const stage of ["text_priority", "real_interface"] as const) {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        await page.locator('fieldset[aria-label^="候选字"]').waitFor({ state: "visible" });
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

    await page.getByRole("button", { name: "接着认" }).click();
  }

  // AC-14: the group-end confirmation is lightweight and advances by itself.
  const groupEnd = page.getByLabel("第 1 组结束");
  await expect(groupEnd).toBeVisible();
  await expect(groupEnd.getByTestId("auto-continue")).toBeVisible();

  // Group 2 opens on its own ~2s later; end there. The learner's lit set must
  // already include the first group.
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
