// AC-2 / PRD F02 — choosing the scene by speaking, before a session exists.
//
// This is verified on the stub STT deliberately: no provider is chosen yet.
// The browser path is production-shaped (real microphone button, recording,
// POST /api/scene-intent); only the transcript comes from the scripted adapter.
//
// It also pins the permission timing: the one-time getUserMedia request must
// happen after the card choice but BEFORE POST /sessions, so the learner is not
// interrupted by a browser prompt in the middle of the priming line.

import { expect, test } from "@playwright/test";
import { configureVoice, reset, SHOT } from "./helpers.ts";

test.describe.configure({ mode: "serial" });

test("AC-2 — saying 打电话 starts the phone-call scene", async ({ page, request }) => {
  await reset(request);
  await configureVoice(request, { stt: { transcript: "打电话", confidence: 0.95 } });

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "今天学什么？" })).toBeVisible();

  // Real microphone button, real recording, stub transcript on the Bridge.
  await page.getByRole("button", { name: "开始说场景名" }).click();
  await page.waitForTimeout(900);
  await page.getByRole("button", { name: "停止录音" }).click();

  await expect(page.getByLabel("场景铺垫")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("登录")).toHaveCount(0);
  await page.screenshot({ path: SHOT("AC-2-voice-scene-match") });
});

test("AC-2 — an unmatched utterance keeps the learner on the card", async ({ page, request }) => {
  await reset(request);
  await configureVoice(request, { stt: { transcript: "猫", confidence: 0.95 } });

  await page.goto("/");
  await page.getByRole("button", { name: "开始说场景名" }).click();
  await page.waitForTimeout(900);
  await page.getByRole("button", { name: "停止录音" }).click();

  await expect(page.getByText("没听清，点一下卡片也行。")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "今天学什么？" })).toBeVisible();
  await expect(page.getByLabel("场景铺垫")).toHaveCount(0);
  await page.screenshot({ path: SHOT("AC-2-voice-scene-no-match") });
});

test("the permission sentence is visible before the browser prompt", async ({ page, request }) => {
  await reset(request);

  // Hold the fake device for a moment so the pre-prompt sentence has a real
  // window to be read (and screenshotted), as it would while a learner decides.
  await page.addInitScript(() => {
    const originalGum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (...args: Parameters<typeof originalGum>) => {
      await new Promise((resolve) => setTimeout(resolve, 800));
      return originalGum(...args);
    };
  });

  await page.goto("/");
  await page.getByRole("button", { name: /打电话/ }).click();
  const note = page.getByTestId("mic-permission-note");
  await expect(note).toContainText("我要用一下你的麦克风，才能听你说话。");
  await page.screenshot({ path: SHOT("AC-2-mic-permission-note") });

  await expect(page.getByLabel("场景铺垫")).toBeVisible({ timeout: 20_000 });
  await expect(note).toHaveCount(0);
});

test("scene familiarity: a familiar answer starts group 1 without a tap", async ({
  page,
  request,
}) => {
  await reset(request);
  await configureVoice(request, { stt: { transcript: "会", confidence: 0.95 } });

  await page.goto("/");
  await page.getByRole("button", { name: /打电话/ }).click();

  // The 8-second probe hears "会" and advances on its own.
  await expect(page.getByLabel("第 1 组开场")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("priming-unfamiliar-note")).toHaveCount(0);
  await page.screenshot({ path: SHOT("PRIMING-probe-familiar") });
});

test("scene familiarity: an unfamiliar answer appends the reassurance line", async ({
  page,
  request,
}) => {
  await reset(request);
  await configureVoice(request, { stt: { transcript: "不会", confidence: 0.95 } });

  await page.goto("/");
  await page.getByRole("button", { name: /打电话/ }).click();

  const note = page.getByTestId("priming-unfamiliar-note");
  await expect(note).toHaveText("不着急，我们慢慢来", { timeout: 30_000 });
  await page.screenshot({ path: SHOT("PRIMING-probe-unfamiliar") });
  // After speaking the line, the normal priming flow continues to group 1.
  await expect(page.getByLabel("第 1 组开场")).toBeVisible({ timeout: 20_000 });
});

test("denied microphone shows the tap fallback and skips the repeat stage", async ({
  page,
  request,
}) => {
  await reset(request);
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException("denied", "NotAllowedError"));
  });

  await page.goto("/");
  await page.getByRole("button", { name: /打电话/ }).click();

  // Scene selection: the click already happened; the denial must not strand it.
  await expect(page.getByText("没有麦克风也能点字学")).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: SHOT("AC-25-mic-denied-scene") });
  await expect(page.getByLabel("场景铺垫")).toBeVisible({ timeout: 20_000 });

  // The probe is skipped when the mic is denied; group 1 then opens on its
  // doubled 6s window without a tap.
  await expect(page.getByLabel("第 1 组开场")).toBeVisible({ timeout: 20_000 });
  await page
    .getByRole("button", { name: "开始跟读" })
    .waitFor({ state: "visible", timeout: 20_000 });

  // Follow-along: pressing the mic fails, so the stage must move on instead of
  // staying stuck on "正在听".
  await page.getByRole("button", { name: "开始跟读" }).click();
  await expect(page.getByText("没有麦克风也能点字学")).toBeVisible();
  await expect(page.locator('fieldset[aria-label^="候选字"]')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('progress[data-variant="group"]')).toHaveAttribute(
    "aria-label",
    /第 2\/3 阶段/,
  );
  await page.screenshot({ path: SHOT("AC-25-mic-denied-repeat") });
});

test("permission is requested once before the session is created", async ({ page, request }) => {
  await reset(request);

  await page.addInitScript(() => {
    const w = window as unknown as {
      lifewordsGumAt: number | null;
      lifewordsSessionAt: number | null;
    };
    w.lifewordsGumAt = null;
    w.lifewordsSessionAt = null;

    const originalGum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = (...args: Parameters<typeof originalGum>) => {
      w.lifewordsGumAt ??= performance.now();
      return originalGum(...args);
    };

    const originalFetch = window.fetch.bind(window);
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("/api/sessions") && w.lifewordsSessionAt === null) {
        w.lifewordsSessionAt = performance.now();
      }
      return originalFetch(input, init);
    };
  });

  await page.goto("/");
  await page.getByRole("button", { name: /打电话/ }).click();
  await expect(page.getByLabel("场景铺垫")).toBeVisible({ timeout: 20_000 });

  const order = await page.evaluate(() => {
    const w = window as unknown as {
      lifewordsGumAt: number | null;
      lifewordsSessionAt: number | null;
    };
    return { gum: w.lifewordsGumAt, session: w.lifewordsSessionAt };
  });

  expect(order.gum).not.toBeNull();
  expect(order.session).not.toBeNull();
  expect(order.gum as number).toBeLessThan(order.session as number);
  await page.screenshot({ path: SHOT("AC-2-mic-permission-before-priming") });
});
