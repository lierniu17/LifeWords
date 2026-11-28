// AC-UI-1..8 — restoration audit against the real page, with screenshots.
//
// This is not a BOT case: it is the batch-5 design walkthrough. It records what
// the real stack renders at 390 / 320 / 1280 and checks the measurable parts of
// DESIGN.md (type scale, tokens, touch sizes, borders, responsive rules).
// Subjective wireframe fidelity is judged from the screenshots in the report.

import { expect, test } from "@playwright/test";

const SHOT = (name: string): string => `design-refs/bot/${name}.png`;

function srgbToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const value = hex.replace("#", "");
  const r = Number.parseInt(value.slice(0, 2), 16);
  const g = Number.parseInt(value.slice(2, 4), 16);
  const b = Number.parseInt(value.slice(4, 6), 16);
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

test.describe.configure({ mode: "serial" });

test("AC-UI-1..8 — real page at 390 / 320 / 1280", async ({ page, request }) => {
  test.setTimeout(300_000);
  const reset = await request.post("/api/test/reset");
  expect(reset.status()).toBe(204);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "今天学什么？" })).toBeVisible();
  await page.screenshot({ path: SHOT("AC-UI-390-entry") });

  // AC-UI-3: palette surfaces and contrast.
  const surfaces = await page.evaluate(() => {
    const main = document.querySelector("main");
    const card = document.querySelector("section[aria-label='今天学什么']");
    return {
      mainBg: main ? getComputedStyle(main).backgroundColor : null,
      mainText: main ? getComputedStyle(main).color : null,
      cardBg: card ? getComputedStyle(card).backgroundColor : null,
    };
  });
  expect(surfaces.mainBg).toBe("rgb(251, 248, 243)");
  expect(surfaces.mainText).toBe("rgb(36, 31, 26)");
  expect(surfaces.cardBg).toBe("rgb(255, 255, 255)");
  expect(contrast("#241F1A", "#FBF8F3")).toBeGreaterThanOrEqual(4.5);
  expect(contrast("#4A443C", "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
  expect(contrast("#FFFFFF", "#0B57D0")).toBeGreaterThanOrEqual(4.5);

  // AC-UI-4: every visible button is at least 64px tall.
  const shortButtons = await page.locator("button").evaluateAll((nodes) =>
    nodes
      .filter((node) => node.getBoundingClientRect().width > 0)
      .map((node) => ({
        label: node.getAttribute("aria-label") ?? node.textContent?.trim().slice(0, 20),
        height: node.getBoundingClientRect().height,
      }))
      .filter((entry) => entry.height < 64),
  );
  expect(shortButtons).toEqual([]);

  // AC-UI-5: 2px borders, and only the design system's radius scale.
  const geometry = await page.evaluate(() => {
    const bad: { reason: string; detail: string }[] = [];
    const allowedRadius = new Set(["0px", "12px", "20px", "28px", "9999px"]);
    for (const el of document.querySelectorAll("body *")) {
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      for (const side of ["Top", "Right", "Bottom", "Left"] as const) {
        const width = cs[`border${side}Width`];
        const style = cs[`border${side}Style`];
        if (style !== "none" && width !== "0px" && width !== "2px") {
          bad.push({ reason: `border-${side.toLowerCase()}`, detail: `${width} ${el.tagName}` });
        }
      }
      for (const side of ["TopLeft", "TopRight", "BottomLeft", "BottomRight"] as const) {
        const radius = cs[`border${side}Radius`];
        // Tailwind v4 spells `rounded-full` as calc(infinity * 1px); Chrome may
        // report that as a huge number rather than the 9999px token. Anything
        // that large is the pill/circle shape from DESIGN.md, not a stray value.
        const numeric = Number.parseFloat(radius);
        const isFull =
          allowedRadius.has(radius) || radius.includes("infinity") || (numeric || 0) >= 1000;
        if (!isFull) {
          bad.push({ reason: `radius-${side.toLowerCase()}`, detail: `${radius} ${el.tagName}` });
        }
      }
    }
    return bad;
  });
  expect(geometry).toEqual([]);

  // AC-UI-3: the deep blue is only the primary action here.
  const accents = await page.evaluate(() => {
    const accent = "rgb(11, 87, 208)";
    const found: { tag: string; label: string | null; height: number }[] = [];
    for (const el of document.querySelectorAll("body *")) {
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      if (cs.backgroundColor === accent || cs.color === accent || cs.borderTopColor === accent) {
        found.push({
          tag: el.tagName,
          label: el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 12) ?? null,
          height: el.getBoundingClientRect().height,
        });
      }
    }
    return found;
  });
  expect(accents.length).toBeGreaterThan(0);
  expect(accents.every((entry) => entry.tag === "BUTTON")).toBe(true);

  // Enter the session.
  await page.getByRole("button", { name: /打电话/ }).click();
  await expect(page.getByLabel("场景铺垫")).toBeVisible();
  await page.screenshot({ path: SHOT("AC-UI-390-priming") });
  await expect(page.getByLabel("第 1 组开场")).toBeVisible({ timeout: 30_000 });
  await page
    .getByRole("button", { name: "开始跟读" })
    .waitFor({ state: "visible", timeout: 20_000 });
  await expect(page.getByTestId("target-word")).toBeVisible();
  await page.screenshot({ path: SHOT("AC-UI-390-icon-guided") });

  // AC-UI-1: status bar → progress → call background → floating card.
  const layers = await page.evaluate(() => {
    const background = document.querySelector('section[aria-label^="来电界面"]');
    const progress = background?.querySelector('progress[data-variant="group"]') ?? null;
    const firstChild = background?.firstElementChild ?? null;
    const card = document.querySelector('article[aria-label^="教学卡片"]');
    const following =
      background && card
        ? Boolean(background.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING)
        : false;
    return {
      hasBackground: Boolean(background),
      hasProgress: Boolean(progress),
      statusFirst: firstChild?.textContent?.includes("9:41") ?? false,
      progressBeforeCard: Boolean(
        progress &&
          card &&
          progress.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING,
      ),
      cardFollowsBackground: following,
      backgroundLabel: background?.getAttribute("aria-label") ?? null,
    };
  });
  expect(layers).toMatchObject({
    hasBackground: true,
    hasProgress: true,
    statusFirst: true,
    progressBeforeCard: true,
    cardFollowsBackground: true,
  });
  expect(layers.backgroundLabel).toContain("来电界面");

  // AC-UI-2: 64 / 20 / 18, 1.7 line-height.
  const type = await page.evaluate(() => {
    const read = (selector: string) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const cs = getComputedStyle(el);
      return { size: parseFloat(cs.fontSize), lineHeight: parseFloat(cs.lineHeight) };
    };
    return {
      word: read('[data-testid="target-word"]'),
      bodyLg: read(".type-body-lg"),
      bodyMd: read(".type-body-md"),
    };
  });
  expect(type.word?.size).toBe(64);
  // Chrome may report 108.797px for 1.7 × 64; one decimal is the real check.
  expect(type.word?.lineHeight).toBeCloseTo(108.8, 1);
  expect(type.bodyLg?.size).toBe(20);
  expect(type.bodyMd?.size).toBe(18);
  for (const entry of [type.word, type.bodyLg, type.bodyMd]) {
    expect(entry?.lineHeight).toBeCloseTo((entry?.size ?? 0) * 1.7, 1);
  }

  const tooSmall = await page.evaluate(() => {
    const offenders: { size: number; text: string }[] = [];
    for (const el of document.querySelectorAll("body *")) {
      // Screen-reader-only cues are not visual text; AC-UI-2 governs what the
      // learner sees.
      if (el.classList.contains("sr-only")) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      const ownText = Array.from(el.childNodes).some(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
      );
      if (!ownText) continue;
      const size = parseFloat(cs.fontSize);
      if (size > 0 && size < 18) {
        offenders.push({ size, text: el.textContent?.trim().slice(0, 16) ?? "" });
      }
    }
    return offenders;
  });
  expect(tooSmall).toEqual([]);

  // AC-UI-4: microphone is 80px, candidates are 136px.
  const mic = await page.getByRole("button", { name: "开始跟读" }).boundingBox();
  expect(mic?.width).toBeCloseTo(80, 0);
  expect(mic?.height).toBeCloseTo(80, 0);

  // The repeat is microphone-only now; a result advances to text_priority.
  await page.getByRole("button", { name: "开始跟读" }).click();
  await page.waitForTimeout(900);
  await page.getByRole("button", { name: "停止录音" }).click();
  await page
    .locator('fieldset[aria-label^="候选字"]')
    .waitFor({ state: "visible", timeout: 20_000 });
  const optionBoxes = await page
    .locator('fieldset[aria-label^="候选字"] button')
    .evaluateAll((nodes) =>
      nodes.map((node) => node.getBoundingClientRect()).map((r) => [r.width, r.height]),
    );
  expect(optionBoxes).toHaveLength(4);
  for (const [width, height] of optionBoxes) {
    expect(width).toBeCloseTo(136, 0);
    expect(height).toBeCloseTo(136, 0);
  }
  await page.screenshot({ path: SHOT("AC-UI-390-text-priority") });

  // AC-UI-6 at 320: no horizontal scroll, 128px candidates, two columns.
  await page.setViewportSize({ width: 320, height: 844 });
  await page.waitForTimeout(100);
  const narrow = await page.evaluate(() => ({
    docScroll: document.documentElement.scrollWidth,
    docClient: document.documentElement.clientWidth,
    bodyScroll: document.body.scrollWidth,
    bodyClient: document.body.clientWidth,
  }));
  expect(narrow.docScroll).toBeLessThanOrEqual(narrow.docClient);
  expect(narrow.bodyScroll).toBeLessThanOrEqual(narrow.bodyClient);
  const narrowBoxes = await page
    .locator('fieldset[aria-label^="候选字"] button')
    .evaluateAll((nodes) =>
      nodes.map((node) => {
        const r = node.getBoundingClientRect();
        return { width: r.width, height: r.height, top: r.top, left: r.left };
      }),
    );
  expect(narrowBoxes).toHaveLength(4);
  for (const box of narrowBoxes) {
    expect(box.width).toBeCloseTo(128, 0);
    expect(box.height).toBeCloseTo(128, 0);
  }
  expect(narrowBoxes[0].top).toBeCloseTo(narrowBoxes[1].top, 0);
  expect(narrowBoxes[0].top).not.toBeCloseTo(narrowBoxes[2].top, 0);
  await page.screenshot({ path: SHOT("AC-UI-320-text-priority") });

  // AC-UI-6 at 1280: no horizontal scroll, content centred and width-capped.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForTimeout(100);
  const wide = await page.evaluate(() => {
    const grid = document.querySelector("main > div");
    const rect = grid?.getBoundingClientRect();
    return {
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
      width: rect?.width ?? 0,
      left: rect?.left ?? 0,
      right: window.innerWidth - (rect?.right ?? 0),
    };
  });
  expect(wide.scroll).toBeLessThanOrEqual(wide.client);
  expect(wide.width).toBeLessThanOrEqual(1200);
  expect(wide.left).toBeGreaterThan(0);
  expect(Math.abs(wide.left - wide.right)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: SHOT("AC-UI-1280-text-priority") });

  // Back to mobile for the state-change audit.
  await page.setViewportSize({ width: 390, height: 844 });

  // AC-UI-7 / AC-UI-8: fallback rungs are structurally different and every
  // state change carries a voice cue.
  const target = "谁";
  const wrongChoice = async (): Promise<string> => {
    const labels = await page
      .locator('fieldset[aria-label^="候选字"] button')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label") ?? ""));
    const wrong = labels.find((label) => label && label !== target);
    if (!wrong) throw new Error("no wrong candidate");
    return wrong;
  };

  await page.locator(`button[aria-label="${await wrongChoice()}"]`).click();
  await expect(page.locator('[role="status"][data-fallback-level="1"]')).toHaveAttribute(
    "data-voice-cue",
    /第 1 级提示/,
  );
  await expect(page.locator('fieldset[aria-label^="候选字"]')).toHaveAttribute("data-count", "4");
  await page.screenshot({ path: SHOT("AC-UI-390-fallback-1") });

  await page.locator(`button[aria-label="${await wrongChoice()}"]`).click();
  await expect(page.locator('[role="status"][data-fallback-level="2"]')).toHaveAttribute(
    "data-voice-cue",
    /第 2 级提示/,
  );
  await expect(page.locator('fieldset[aria-label^="候选字"]')).toHaveAttribute("data-count", "2");
  await page.screenshot({ path: SHOT("AC-UI-390-fallback-2") });

  await page.locator(`button[aria-label="${await wrongChoice()}"]`).click();
  await expect(page.locator('[role="status"][data-fallback-level="3"]')).toHaveAttribute(
    "data-voice-cue",
    /第 3 级提示/,
  );
  await expect(page.getByRole("img", { name: target })).toBeVisible();
  await page.screenshot({ path: SHOT("AC-UI-390-fallback-3") });

  const feedback = page.locator('[data-variant="feedback"]');
  const answerCorrect = async (word: string): Promise<void> => {
    await page.getByRole("button", { name: word, exact: true }).click();
    // The final attempt of a word jumps straight to the word-complete card.
    await Promise.race([
      feedback.waitFor({ state: "visible", timeout: 10_000 }).catch(() => undefined),
      page
        .getByText("这个字学完了")
        .waitFor({ state: "visible", timeout: 10_000 })
        .catch(() => undefined),
    ]);
    await feedback.waitFor({ state: "hidden", timeout: 10_000 }).catch(() => undefined);
  };

  // A correct answer on rung 3 still carries `had_fallback`, so it does not
  // light; the next unprompted correct answer does. AC-UI-7 checks that this
  // change is announced while the feedback card is on screen.
  await page.getByRole("button", { name: target, exact: true }).click();
  await feedback.waitFor({ state: "visible" });
  await feedback.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: target, exact: true }).click();
  await expect(page.locator('[data-lit="true"]')).toHaveAttribute("data-voice-cue", /已点亮/);
  await page.screenshot({ path: SHOT("AC-UI-390-feedback") });

  // Group-end card is a spoken state change (screenshot from the same run).
  await feedback.waitFor({ state: "hidden" });
  await page.getByTestId("real-interface").waitFor();
  await answerCorrect(target);
  await answerCorrect(target);
  const wordComplete = page.getByText("这个字学完了");
  await wordComplete.waitFor({ state: "visible" });
  await wordComplete.waitFor({ state: "hidden" });
  for (const word of ["妈", "家"]) {
    await page.getByRole("button", { name: "开始跟读" }).click();
    await page.waitForTimeout(900);
    await page.getByRole("button", { name: "停止录音" }).click();
    await page.locator('fieldset[aria-label^="候选字"]').waitFor({
      state: "visible",
      timeout: 20_000,
    });
    await answerCorrect(word);
    await answerCorrect(word);
    await page.getByTestId("real-interface").waitFor();
    await answerCorrect(word);
    await answerCorrect(word);
    await wordComplete.waitFor({ state: "visible" });
    await wordComplete.waitFor({ state: "hidden" });
  }
  const groupEnd = page.getByLabel("第 1 组结束");
  await expect(groupEnd).toBeVisible();
  await expect(groupEnd).toHaveAttribute("data-voice-cue", /第 1 组学完了/);
  await page.screenshot({ path: SHOT("AC-UI-390-group-end") });
});
