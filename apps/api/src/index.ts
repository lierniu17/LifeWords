// Node.js entry — the only file that reads process env or opens a socket.
//
// ADR 0001: the Bridge runs on Node.js + Hono, not Cloudflare Workers. The
// template's `export default app` for a Worker runtime is therefore replaced by
// an explicit `serve()`; everything above this line stays runtime-agnostic.

import { readFileSync } from "node:fs";
import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { createDb } from "./db/client.ts";
import { createVoiceAdapters } from "./voice/index.ts";

const DEFAULT_DATABASE_URL = "postgres://lifewords:lifewords@127.0.0.1:5432/lifewords";

function readVersion(): string {
  if (process.env.APP_VERSION) return process.env.APP_VERSION;
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
    version?: string;
  };
  return pkg.version ?? "0.0.0";
}

const version = readVersion();
const databaseUrl = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL;
const e2eSupport = process.env.E2E_SUPPORT === "1";
const port = Number(process.env.PORT ?? 8787);
const hostname = process.env.HOST ?? "127.0.0.1";
// No provider is selected, so "stub" is the only working mode today. A real
// adapter set exists as empty shells; choosing "real" before implementing it
// makes calls fail loudly rather than pretending to be integrated.
const voiceMode = process.env.VOICE_ADAPTER === "real" ? "real" : "stub";

const handle = createDb(databaseUrl);
const app = createApp({
  db: handle.db,
  version,
  e2eSupport,
  voice: createVoiceAdapters(voiceMode),
});

const server = serve({ fetch: app.fetch, port, hostname }, (info) => {
  console.log(`[api] listening on http://${hostname}:${info.port} (version ${version})`);
});

// Close the pool on the way out. Without this, `tsx watch` restarts and a
// container stop leave PostgreSQL connections behind until it runs out.
const shutdown = (signal: string) => {
  console.log(`[api] ${signal} received, shutting down`);
  server.close(() => {
    void handle.close().finally(() => process.exit(0));
  });
};
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
