// Boots the full local stack, the way production is shaped.
//
//   pnpm e2e:boot          — bring a throwaway stack up and leave it running
//                            (⑤a e2e:bot: an agent drives it with chrome-devtools)
//   pnpm e2e:regression    — bring it up, run the Playwright suite (⑤b), tear it down
//
// What comes up:
//   1. a throwaway PostgreSQL database, migrated with the real migrations/
//   2. the Node API (`tsx src/index.ts`) on a slot-scoped port
//   3. `vite` — serves the SPA and proxies /api to the API
//
// The template booted wrangler + D1; ADR 0001 replaced that with Node + pg, so
// migration and teardown now hit PostgreSQL. The properties that mattered are
// unchanged: a real stack, a throwaway database, per-slot ports.
//
// Ports derive from E2E_SLOT so several worktrees can run a stack at once;
// same slot twice collides, different slots never touch. Port taken → pick
// another slot; never kill the process holding it (testing.md explains why).

import { type ChildProcess, spawn } from "node:child_process";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeEphemeralDatabase } from "./ephemeral-state.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..", "..");
const API_DIR = join(REPO, "apps", "api");
const WEB_DIR = join(REPO, "apps", "web");

/**
 * Slot 0 is the default. A malformed value throws rather than falling back —
 * silently landing on slot 0 is the exact collision the slot exists to prevent.
 */
function resolveSlot(raw: string | undefined): number {
  if (raw === undefined || raw === "") return 0;
  const slot = Number(raw);
  if (!Number.isInteger(slot) || slot < 0 || slot > 99) {
    throw new Error(`E2E_SLOT must be an integer in 0..99, got ${JSON.stringify(raw)}`);
  }
  return slot;
}

const SLOT = resolveSlot(process.env.E2E_SLOT);
export const WORKER_PORT = 8830 + SLOT * 10;
// The tester only ever opens this port: Vite proxies /api onward, so the browser
// sees one origin exactly as it does in production.
export const VITE_PORT = 6173 + SLOT * 10;
export const BASE_URL = `http://127.0.0.1:${VITE_PORT}`;

function log(...args: unknown[]): void {
  console.log(`[e2e#${SLOT}]`, ...args);
}

/** Fail fast if a port is taken, instead of letting two processes die confusingly. */
async function assertPortFree(port: number, label: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const srv = createServer();
    srv.once("error", (err: NodeJS.ErrnoException) => {
      reject(
        new Error(
          err.code === "EADDRINUSE"
            ? `${label} port ${port} is already in use. Another stack on slot ${SLOT}? ` +
                `Pick a free slot with E2E_SLOT=<n> — do not kill the process holding it.`
            : `${label} port ${port} check failed: ${err.message}`,
        ),
      );
    });
    srv.once("listening", () => srv.close(() => resolve()));
    srv.listen(port, "127.0.0.1");
  });
}

/** Poll until `url` answers, or throw. Cheaper and more honest than a sleep. */
async function waitForHttp(url: string, label: string, timeoutMs = 90_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // Not up yet — keep polling.
    }
    await new Promise((r) => setTimeout(r, 300));
  }

  throw new Error(`${label} did not become ready within ${timeoutMs}ms at ${url}`);
}

export interface Stack {
  baseUrl: string;
  workerUrl: string;
  stop: () => Promise<void>;
}

/** pnpm is a .cmd shim on Windows; spawning the bare name ENOENTs there. */
const PNPM = process.platform === "win32" ? "pnpm.cmd" : "pnpm";

/** Set while teardown is deliberately killing the stack, so exits are not "unexpected". */
let intentionalStop = false;

function run(
  cmd: string,
  args: string[],
  cwd: string,
  name: string,
  env: NodeJS.ProcessEnv,
): ChildProcess {
  const child = spawn(cmd, args, {
    cwd,
    // Inherited stdio so API/vite errors land in the same scrollback.
    stdio: ["ignore", "inherit", "inherit"],
    env: { ...process.env, ...env },
    // Node on Windows refuses to execute a `.cmd` shim without a shell
    // (spawn EINVAL). The pnpm command has to go through cmd.exe there; the
    // repo path contains no spaces, so joining the arguments is safe.
    shell: process.platform === "win32",
  });

  child.on("exit", (code, signal) => {
    if (!intentionalStop && signal !== "SIGTERM" && code !== 0 && code !== null) {
      log(`${name} exited unexpectedly with code ${code}`);
    }
  });

  return child;
}

function runToEnd(
  cmd: string,
  args: string[],
  cwd: string,
  name: string,
  env: NodeJS.ProcessEnv,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const child = run(cmd, args, cwd, name, env);
    child.on("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`${name} failed with code ${code}`)),
    );
  });
}

/**
 * Bring the stack up. Creates and migrates the throwaway database first: the
 * API will happily start against a database with no tables and then fail every
 * request with a confusing SQL error.
 */
export async function bootStack(): Promise<Stack> {
  await assertPortFree(WORKER_PORT, "api");
  await assertPortFree(VITE_PORT, "vite");

  const database = await makeEphemeralDatabase(SLOT);
  log(`throwaway database ${database.name}`);

  const children: ChildProcess[] = [];

  // On Windows the direct child is the pnpm.cmd shim; killing it leaves vite
  // and tsx running as grandchildren, holding their ports and keeping a stale
  // stack alive across runs. /T kills the whole tree. Elsewhere SIGTERM is
  // enough and propagates through the process group.
  const killTree = (child: ChildProcess): void => {
    if (child.pid === undefined) return;
    if (process.platform === "win32") {
      spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
      return;
    }
    child.kill("SIGTERM");
  };

  const stop = async (): Promise<void> => {
    intentionalStop = true;
    for (const child of children) killTree(child);
    // Give them a moment to release ports and database connections before the
    // drop, and before a subsequent boot checks the ports.
    await new Promise((r) => setTimeout(r, 800));
    await database.drop();
  };

  try {
    log("applying migrations…");
    await runToEnd(PNPM, ["exec", "drizzle-kit", "migrate"], API_DIR, "migrate", {
      DATABASE_URL: database.url,
    });

    log(`starting api on :${WORKER_PORT}…`);
    children.push(
      run(PNPM, ["exec", "tsx", "src/index.ts"], API_DIR, "api", {
        DATABASE_URL: database.url,
        PORT: String(WORKER_PORT),
        E2E_SUPPORT: "1",
        // Never inherit "real" from the shell: tests must not call a paid service.
        VOICE_ADAPTER: "stub",
      }),
    );

    log(`starting vite on :${VITE_PORT}…`);
    children.push(
      run(
        PNPM,
        [
          "exec",
          "vite",
          "--port",
          String(VITE_PORT),
          "--strictPort",
          "--host",
          "127.0.0.1",
          // Vite's command lock is per project directory, not per port, so it
          // would refuse a second stack even though E2E_SLOT gave us a free
          // port. Parallel slots (and an agent's dev server) are exactly what
          // the slot scheme exists for — bypassing the lock is what makes that
          // promise true.
          "--bypass-lock",
        ],
        WEB_DIR,
        "vite",
        { E2E_WORKER_PORT: String(WORKER_PORT) },
      ),
    );

    const workerUrl = `http://127.0.0.1:${WORKER_PORT}`;

    // /api/health is skeleton (it survives instantiation) and also proves
    // PostgreSQL is reachable, which a business endpoint would only imply.
    await waitForHttp(`${workerUrl}/api/health`, "api");
    await waitForHttp(BASE_URL, "vite");

    return { baseUrl: BASE_URL, workerUrl, stop };
  } catch (err) {
    await stop();
    throw err;
  }
}

// Run directly (`pnpm e2e:boot`): boot and stay up for manual or agent-driven
// exploration with chrome-devtools.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const stack = await bootStack();

  log("");
  log(`READY  ${stack.baseUrl}`);
  log(`  API docs   ${stack.workerUrl}/docs`);
  log(`  OpenAPI    ${stack.workerUrl}/openapi.json`);
  log(`  Health     ${stack.workerUrl}/api/health`);
  log("");
  log("Ctrl-C to stop (the throwaway database is dropped with it).");

  const shutdown = () => {
    void stack.stop().then(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
