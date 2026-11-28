// Shared driving helpers for BOT-1..5.
//
// Everything here uses the production UI: candidate taps, the repeat button,
// and the real microphone control (the browser is launched with Chromium's fake
// audio device by playwright.bot.config.ts). No `?voiceStub=` paths.

import { type APIRequestContext, expect, type Page } from "@playwright/test";

export const GROUPS = [
  ["谁", "妈", "家"],
  ["接", "喂", "听", "说"],
  ["打", "电", "话", "通"],
  ["挂", "断", "时", "回"],
];

export const SHOT = (name: string): string => `design-refs/bot/${name}.png`;

export async function reset(request: APIRequestContext): Promise<void> {
  const res = await request.post("/api/test/reset");
  expect(res.status()).toBe(204);
  // The voice adapters are stack singletons, so a previous case's injected
  // outage would otherwise leak into the next one. Reset them with the data.
  const voice = await request.post("/api/test/voice", { data: { reset: true } });
  expect(voice.status()).toBe(200);
}

export async function configureVoice(
  request: APIRequestContext,
  body: Record<string, unknown>,
): Promise<void> {
  const res = await request.post("/api/test/voice", { data: body });
  expect(res.status()).toBe(200);
}

export async function openScene(page: Page, request: APIRequestContext): Promise<void> {
  await reset(request);
  await page.goto("/");
  await page.getByRole("button", { name: /打电话/ }).click();
}

export async function passPriming(page: Page): Promise<void> {
  // There is no confirmation button: the priming speech + familiarity probe
  // finish, then the 3s window opens group 1 (6s if the mic is unavailable).
  await expect(page.getByLabel("第 1 组开场")).toBeVisible({ timeout: 30_000 });
}

export async function startGroup(page: Page): Promise<void> {
  // The group intro advances by itself after 3s (6s without a mic); the
  // microphone button is the signal that teaching has begun.
  await page
    .getByRole("button", { name: "开始跟读" })
    .waitFor({ state: "visible", timeout: 20_000 });
}

export function options(page: Page) {
  return page.locator('fieldset[aria-label^="候选字"]');
}

export async function progressLabel(page: Page): Promise<string> {
  return (await page.locator('progress[data-variant="group"]').getAttribute("aria-label")) ?? "";
}

export async function clickMicOnce(page: Page, activity = "跟读"): Promise<void> {
  // Explicit timeouts turn a stuck microphone into a fast, readable failure
  // instead of burning the whole 5-minute test budget.
  await page.getByRole("button", { name: `开始${activity}` }).click({ timeout: 15_000 });
  await page.waitForTimeout(900);
  await page.getByRole("button", { name: "停止录音" }).click({ timeout: 15_000 });
}

export async function answerCorrect(page: Page, word: string): Promise<void> {
  await options(page).waitFor({ state: "visible" });
  await page.getByRole("button", { name: word, exact: true }).click();
  const feedback = page.locator('[data-variant="feedback"]');
  // The final correct attempt of a word goes straight to the word-complete
  // card; every earlier one dwells on the feedback card first. Wait for
  // whichever state actually arrives, then for the feedback to clear.
  await Promise.race([
    feedback.waitFor({ state: "visible", timeout: 10_000 }).catch(() => undefined),
    page
      .getByText("这个字学完了")
      .waitFor({ state: "visible", timeout: 10_000 })
      .catch(() => undefined),
  ]);
  await feedback.waitFor({ state: "hidden", timeout: 10_000 }).catch(() => undefined);
}

export async function completeWord(page: Page, word: string): Promise<void> {
  // The repeat is now the microphone only; either an STT result or the 8s
  // silence window moves to text_priority.
  await clickMicOnce(page);
  await options(page).waitFor({ state: "visible", timeout: 20_000 });

  await answerCorrect(page, word);
  await answerCorrect(page, word);
  await page.getByTestId("real-interface").waitFor({ state: "visible" });
  await answerCorrect(page, word);
  await answerCorrect(page, word);

  // Word-complete is a 900ms pane, then the next word (or the group end).
  const complete = page.getByText("这个字学完了");
  await complete.waitFor({ state: "visible", timeout: 15_000 });
  await complete.waitFor({ state: "hidden", timeout: 15_000 });
}

export async function completeGroup(page: Page, words: string[]): Promise<void> {
  for (const word of words) await completeWord(page, word);
}

export async function expectGroupIntro(page: Page, group: number): Promise<void> {
  await expect(page.getByLabel(`第 ${group} 组开场`)).toBeVisible();
}

export async function expectGroupEnd(page: Page, group: number): Promise<void> {
  await expect(page.getByLabel(`第 ${group} 组结束`)).toBeVisible();
}

/** The summary's lit-card grid (the outer section shares the same aria-label). */
export function litGrid(page: Page) {
  return page.locator('section[aria-label="今天的全部点亮"][data-count]');
}

export async function readStoredSessionId(page: Page): Promise<string> {
  return page.evaluate(() => {
    const learnerId = localStorage.getItem("lifewords.learner_id.v1") ?? "";
    const raw = localStorage.getItem(`lifewords.progress.v1.${learnerId}`);
    if (!raw) throw new Error("no stored progress");
    return (JSON.parse(raw) as { sessionId: string }).sessionId;
  });
}
