// ⑤b — the session must fit a 390×844 phone without scrolling or covering.
//
// The learner cannot read, so anything below the fold or under another control
// effectively does not exist, and anything written for developers is noise they
// cannot tell apart from an instruction. These checks came out of the
// 2026-12-01 walkthrough:
//   * the fatigue icon sat on top of an answer tile, and one tap ends the session;
//   * after a miss the hint was printed twice, pushing tiles below the fold;
//   * "画面已淡出" and the screenshot-placeholder copy were shown to learners;
//   * the "对了" card vanished after 0.9s, before its own line was spoken.

import { expect, type Page, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });
test.describe.configure({ mode: "serial" });

const TARGET = "谁";
const MISS_LINE = "没关系，我再念一遍，慢慢看。";

interface Box {
  name: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Every answer tile is fully on screen at scroll 0 and nothing covers it. */
async function expectTilesReachable(page: Page): Promise<void> {
  const layout = await page.evaluate(() => {
    const box = (el: Element, name: string) => {
      const r = el.getBoundingClientRect();
      return { name, left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    };
    const tiles = Array.from(
      document.querySelectorAll('fieldset[aria-label^="候选字"] button'),
    ).map((el) => box(el, el.getAttribute("aria-label") ?? ""));
    const fatigue = document.querySelector('button[aria-label="累了，先到这"]');
    return {
      viewportHeight: window.innerHeight,
      scrollY: window.scrollY,
      tiles,
      fatigue: fatigue ? box(fatigue, "fatigue") : null,
    };
  });

  expect(layout.tiles.length).toBeGreaterThan(0);
  expect(layout.scrollY).toBe(0);
  for (const tile of layout.tiles) {
    expect(tile.top, `${tile.name} starts on screen`).toBeGreaterThanOrEqual(0);
    expect(tile.bottom, `${tile.name} ends above the fold`).toBeLessThanOrEqual(
      layout.viewportHeight,
    );
  }
  if (layout.fatigue) {
    const f: Box = layout.fatigue;
    for (const tile of layout.tiles) {
      const overlaps =
        f.left < tile.right && f.right > tile.left && f.top < tile.bottom && f.bottom > tile.top;
      expect(overlaps, `fatigue icon covers ${tile.name}`).toBe(false);
    }
  }
}

async function expectNoDeveloperCopy(page: Page): Promise<void> {
  await expect(page.getByText("画面已淡出")).toHaveCount(0);
  await expect(page.getByText(/截屏占位/)).toHaveCount(0);
}

test("pick-the-word screens fit a phone and keep feedback on screen", async ({ page, request }) => {
  test.setTimeout(120_000);
  expect((await request.post("/api/test/reset")).status()).toBe(204);

  await page.goto("/");
  await page.getByRole("button", { name: /打电话/ }).click();
  await page
    .getByRole("button", { name: "开始跟读" })
    .waitFor({ state: "visible", timeout: 40_000 });
  await page.getByRole("button", { name: "开始跟读" }).click();
  await page.waitForTimeout(900);
  await page.getByRole("button", { name: "停止录音" }).click();

  const tiles = page.locator('fieldset[aria-label^="候选字"]');
  await tiles.waitFor({ state: "visible", timeout: 20_000 });

  // Listen-and-pick, first try.
  await expectTilesReachable(page);
  await expectNoDeveloperCopy(page);

  // A miss: the hint is said once, and every tile is still reachable.
  const labels = await tiles
    .getByRole("button")
    .evaluateAll((buttons) => buttons.map((b) => b.getAttribute("aria-label") ?? ""));
  const wrong = labels.find((label) => label !== TARGET);
  expect(wrong).toBeTruthy();
  await tiles.getByRole("button", { name: wrong, exact: true }).click();
  // Printed once on screen; the hint strip keeps a screen-reader copy only.
  await expect(page.getByText(MISS_LINE).first()).toBeAttached();
  const printed = await page
    .getByText(MISS_LINE)
    .evaluateAll((nodes) => nodes.filter((n) => n.getBoundingClientRect().height > 2).length);
  expect(printed).toBe(1);
  await expectTilesReachable(page);

  // A hit: the confirmation stays long enough to be seen and heard.
  await tiles.getByRole("button", { name: TARGET, exact: true }).click();
  const feedback = page.locator('[data-variant="feedback"]');
  await expect(feedback).toBeVisible();
  await page.waitForTimeout(1_500);
  await expect(feedback).toBeVisible();

  // Each stage asks more than once; answer until the real-interface stage opens.
  const realInterface = page.getByTestId("real-interface");
  for (let attempt = 0; attempt < 3 && !(await realInterface.isVisible()); attempt += 1) {
    await feedback.waitFor({ state: "hidden", timeout: 10_000 });
    if (await realInterface.isVisible()) break;
    await tiles.getByRole("button", { name: TARGET, exact: true }).click();
    await feedback.waitFor({ state: "visible", timeout: 10_000 });
  }
  await feedback.waitFor({ state: "hidden", timeout: 10_000 });
  await expect(realInterface).toBeVisible({ timeout: 15_000 });
  await expectTilesReachable(page);
  await expectNoDeveloperCopy(page);
});
