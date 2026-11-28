// Route seam — SSE replay, Last-Event-ID resume and dedupe (AC-23).
//
// A stream is read only after the session is ended so it terminates at the
// `done` event instead of following forever. `follow=0` makes replay explicit.

import { PHONE_CALL_SCENE_ID } from "@app/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import type { DbHandle } from "../src/db/client.ts";
import { truncateAll } from "../src/repositories/test-support-repository.ts";
import { connectTestDb } from "./test-database.ts";

let handle: DbHandle;

beforeAll(() => {
  handle = connectTestDb();
});

afterAll(async () => {
  await handle.close();
});

beforeEach(async () => {
  await truncateAll(handle.db);
});

interface Frame {
  id?: string;
  event?: string;
  data: { id?: string; type?: string; lit_words?: string[] };
}

function parseSse(text: string): Frame[] {
  return text
    .split(/\n\n/)
    .map((block) => {
      const frame: Frame = { data: {} };
      for (const line of block.split("\n")) {
        if (line.startsWith("id: ")) frame.id = line.slice(4).trim();
        else if (line.startsWith("event: ")) frame.event = line.slice(7).trim();
        else if (line.startsWith("data: ")) {
          frame.data = JSON.parse(line.slice(6)) as Frame["data"];
        }
      }
      return frame;
    })
    .filter((frame) => frame.event !== undefined);
}

async function createAndEnd(learnerId = "sse-learner") {
  const app = createApp({ db: handle.db, version: "test" });
  const created = (await (
    await app.request("/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.10" },
      body: JSON.stringify({ learner_id: learnerId, scene_id: PHONE_CALL_SCENE_ID }),
    })
  ).json()) as { session_id: string };

  const ended = await app.request(`/api/sessions/${created.session_id}/end`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ reason: "completed" }),
  });
  expect(ended.status).toBe(200);
  return { app, sessionId: created.session_id };
}

async function readStream(
  app: ReturnType<typeof createApp>,
  sessionId: string,
  options: { lastEventId?: string } = {},
): Promise<Frame[]> {
  const headers: Record<string, string> = {};
  if (options.lastEventId) headers["Last-Event-ID"] = options.lastEventId;
  const res = await app.request(`/api/sessions/${sessionId}/events?follow=0`, { headers });
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toContain("text/event-stream");
  return parseSse(await res.text());
}

describe("GET /api/sessions/{id}/events", () => {
  it("replays every event with a strictly increasing id and closes on done", async () => {
    const { app, sessionId } = await createAndEnd();
    const frames = await readStream(app, sessionId);

    expect(frames.map((frame) => frame.id)).toEqual(["1", "2", "3", "4"]);
    expect(frames.map((frame) => frame.event)).toEqual(["thinking", "content", "status", "done"]);

    const done = frames[frames.length - 1];
    expect(done.data).toMatchObject({ type: "done", lit_words: [] });
    expect(done.data).not.toHaveProperty("next_options");
    expect(done.data).not.toHaveProperty("options");
  });

  it("resumes strictly after Last-Event-ID without repeating delivered events", async () => {
    const { app, sessionId } = await createAndEnd("sse-resume");
    const first = await readStream(app, sessionId);
    // The client saw ids 1 and 2 before the connection dropped.
    const resumed = await readStream(app, sessionId, { lastEventId: "2" });

    expect(first.map((frame) => frame.id)).toEqual(["1", "2", "3", "4"]);
    expect(resumed.map((frame) => frame.id)).toEqual(["3", "4"]);

    for (const frame of resumed) {
      expect(Number(frame.id)).toBeGreaterThan(2);
    }
  });

  it("returns only the tail when Last-Event-ID is the last event", async () => {
    const { app, sessionId } = await createAndEnd("sse-tail");
    const frames = await readStream(app, sessionId, { lastEventId: "4" });
    expect(frames).toEqual([]);
  });

  it("404s an unknown session", async () => {
    const app = createApp({ db: handle.db, version: "test" });
    const res = await app.request("/api/sessions/nope/events?follow=0");
    expect(res.status).toBe(404);
  });
});
