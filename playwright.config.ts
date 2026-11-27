import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";

// ⑤b main-flow regression against the real local stack. `globalSetup` boots
// the Node API + Vite on a throwaway PostgreSQL database and tears them down
// after, so `pnpm e2e:regression` is one command with no manual prerequisites
// beyond a reachable PostgreSQL server (docker compose up -d). (⑤a e2e:bot is
// not here: an agent runs the spec's BOT cases with chrome-devtools against
// `pnpm e2e:boot` — see project-guide/testing.md.)
//
// Ports come from E2E_SLOT (see tests/e2e/boot.ts), so this config must derive
// the base URL the same way rather than hardcoding one.
const SLOT = Number(process.env.E2E_SLOT ?? 0);
const VITE_PORT = 6173 + SLOT * 10;

// The scene picker now asks for microphone permission before priming. Without a
// fake device the browser has nothing to grant in headless, so the main-flow
// regression would sit on its permission path instead of exercising the product.
const FAKE_AUDIO = fileURLToPath(new URL("./tests/bot/fixtures/speech.wav", import.meta.url))
  .split("\\")
  .join("/");

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.spec.ts",
  globalSetup: "./tests/e2e/global-setup.ts",

  // The suite shares one database, so specs run serially (see the
  // describe.configure in the spec files too).
  workers: 1,
  fullyParallel: false,

  // A stack that fails to boot should fail loudly and once, not retry for
  // minutes. CI gets one retry to absorb genuine flake.
  retries: process.env.CI ? 1 : 0,
  timeout: 30_000,
  expect: { timeout: 10_000 },

  reporter: process.env.CI ? [["github"], ["list"]] : [["list"]],

  use: {
    baseURL: `http://127.0.0.1:${VITE_PORT}`,
    // Animations are the top source of E2E flake: an assertion can land on a
    // node that is still fading out. This flips prefers-reduced-motion, which
    // styles.css already honours — so the same rule that serves accessibility
    // also makes the suite deterministic.
    contextOptions: { reducedMotion: "reduce" },
    launchOptions: {
      args: [
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
        `--use-file-for-fake-audio-capture=${FAKE_AUDIO}`,
      ],
    },
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },

  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
