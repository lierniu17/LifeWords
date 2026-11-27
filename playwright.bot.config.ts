// ⑤a — BOT-1..BOT-5 against the real stack.
//
// These are the spec's acceptance walkthroughs, so they are driven through the
// browser exactly as a learner would: the real microphone button, a fake audio
// device, real HTTP turns, real PostgreSQL. There is deliberately no
// `?voiceStub=` in any of them.
//
// Run with: pnpm exec playwright test -c playwright.bot.config.ts
// The stack boots and tears down through the same globalSetup as ⑤b.

import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";

const SLOT = Number(process.env.E2E_SLOT ?? 0);
const VITE_PORT = 6173 + SLOT * 10;

// Chromium reads this flag before the page exists; the path must be absolute
// and use forward slashes even on Windows.
const FAKE_AUDIO = fileURLToPath(new URL("./tests/bot/fixtures/speech.wav", import.meta.url))
  .split("\\")
  .join("/");

export default defineConfig({
  testDir: "./tests/bot",
  testMatch: "**/*.spec.ts",
  globalSetup: "./tests/e2e/global-setup.ts",

  workers: 1,
  fullyParallel: false,
  retries: 0,
  // BOT-1 walks all four groups; BOT-5 waits out the 20-minute cap.
  timeout: 300_000,
  expect: { timeout: 15_000 },

  reporter: [["list"]],

  use: {
    baseURL: `http://127.0.0.1:${VITE_PORT}`,
    viewport: { width: 390, height: 844 },
    contextOptions: { reducedMotion: "reduce" },
    launchOptions: {
      args: [
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
        `--use-file-for-fake-audio-capture=${FAKE_AUDIO}`,
      ],
    },
    // Tracing writes a large artifact on every failure path; on Windows it has
    // produced an ENOENT at browserContext.close that masks an otherwise green
    // walkthrough. The screenshots are the evidence this suite needs.
    trace: "off",
    screenshot: "only-on-failure",
  },

  // The project-level `use` wins over the top-level one, so the phone viewport
  // has to be repeated here — otherwise Desktop Chrome's 1280×720 replaces the
  // 390×844 the BOT preconditions require.
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 } },
    },
  ],
});
