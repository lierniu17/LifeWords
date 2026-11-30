// Route + database seam — a real session now writes evidence and summaries.
//
// The point of these tests is not the HTTP status codes; it is that a completed
// UI walkthrough leaves rows in mastery_evidence, moves scene_progress, and
// produces a done event whose lit_words are no longer empty.

import { PHONE_CALL_SCENE_ID } from "@app/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DbHandle } from "../src/db/client.ts";
import { telemetryEvents } from "../src/db/schema.ts";
import { listEvidenceBySession } from "../src/repositories/mastery-evidence-repository.ts";
import { findSceneProgress } from "../src/repositories/scene-progress-repository.ts";
import { findSummary } from "../src/repositories/session-summary-repository.ts";
import { truncateAll } from "../src/repositories/test-support-repository.ts";
import { makeTurnHelpers } from "./session-turn-helpers.ts";
import { connectTestDb } from "./test-database.ts";

let handle: DbHandle;
let h: ReturnType<typeof makeTurnHelpers>;

beforeAll(() => {
  handle = connectTestDb();
  h = makeTurnHelpers(handle.db);
});

afterAll(async () => {
  await handle.close();
});

beforeEach(async () => {
  await truncateAll(handle.db);
});

describe("POST /api/sessions/{id}/turn — persistence", () => {
  it("returns the stored resume point at creation (AC-24)", async () => {
    const app = h.appWith();
    const created = await h.createSession(app);

    expect(created.progress).toEqual({
      group_index: 1,
      word_index: 0,
      stage: "scene_priming",
      current_word: "谁",
    });
  });

  it("start -> repeat_end -> four correct taps records evidence and moves progress", async () => {
    const app = h.appWith();
    const sessionId = await h.startLesson(app);

    const first = await h.tap(app, sessionId, "谁");
    expect(first).toMatchObject({
      kind: "judged",
      correct: true,
      evidence_recorded: true,
      stage: "text_priority",
    });
    expect(first.lit_words).toContain("谁");

    const second = await h.tap(app, sessionId, "谁");
    expect(second.stage).toBe("real_interface");

    await h.tap(app, sessionId, "谁");
    const completed = await h.tap(app, sessionId, "谁");
    expect(completed).toMatchObject({
      word_complete: true,
      current_word: "妈",
      stage: "icon_guided",
      group_complete: false,
    });

    const evidence = await listEvidenceBySession(handle.db, sessionId);
    expect(evidence).toHaveLength(4);
    expect(evidence.every((row) => row.word === "谁" && row.correct)).toBe(true);
    expect(evidence.map((row) => row.stage)).toEqual([
      "text_priority",
      "text_priority",
      "real_interface",
      "real_interface",
    ]);

    const stored = await findSceneProgress(handle.db, "turn-learner", PHONE_CALL_SCENE_ID);
    expect(stored).toMatchObject({
      group_index: 1,
      word_index: 1,
      current_word: "妈",
      stage: "icon_guided",
    });
  });

  it("writes fallback-level evidence and rolls over after rung 3 fails", async () => {
    const app = h.appWith();
    const sessionId = await h.startLesson(app);

    const first = await h.tap(app, sessionId, "维", 0);
    expect(first).toMatchObject({ correct: false, evidence_recorded: true });
    await h.tap(app, sessionId, "维", 1);
    await h.tap(app, sessionId, "维", 2);
    const exhausted = await h.tap(app, sessionId, "维", 3);

    expect(exhausted).toMatchObject({
      correct: false,
      struggling_word: "谁",
      current_word: "妈",
      stage: "icon_guided",
    });
    expect(exhausted.struggling_words).toContain("谁");

    const evidence = await listEvidenceBySession(handle.db, sessionId);
    expect(evidence.map((row) => row.fallback_level)).toEqual([0, 1, 2, 3]);
    expect(evidence.every((row) => !row.correct)).toBe(true);
  });

  it("a finished session's done event carries lit words", async () => {
    const app = h.appWith();
    const sessionId = await h.startLesson(app);
    await h.tap(app, sessionId, "谁");
    await h.tap(app, sessionId, "谁");
    await h.tap(app, sessionId, "谁");
    await h.tap(app, sessionId, "谁");
    await h.end(app, sessionId);

    const replay = await app.request(`/api/sessions/${sessionId}/events?follow=0`);
    const text = await replay.text();
    expect(text).toContain('"type":"done"');
    expect(text).toContain('"lit_words":["谁"]');

    const summary = await findSummary(handle.db, sessionId);
    expect(summary).not.toBeNull();
    expect(summary?.words_mastered).toEqual([]);
    expect(summary?.visited_scenes).toEqual([PHONE_CALL_SCENE_ID]);
  });

  it("a struggling word reaches the persisted summary", async () => {
    const app = h.appWith();
    const sessionId = await h.startLesson(app);
    await h.tap(app, sessionId, "维", 0);
    await h.tap(app, sessionId, "维", 1);
    await h.tap(app, sessionId, "维", 2);
    await h.tap(app, sessionId, "维", 3);
    await h.end(app, sessionId, "ended_early");

    const summary = await findSummary(handle.db, sessionId);
    expect(summary?.struggling_words).toContain("谁");
    expect(summary?.fallback_count).toBeGreaterThanOrEqual(2);
    expect(summary?.user_choice).toBe("ended_early");
  });
});

describe("POST /api/sessions/{id}/turn — voice bands", () => {
  const spoken = {
    mode: "voice",
    context: "verify",
    audio_base64: Buffer.from("audio").toString("base64"),
    mime_type: "audio/webm",
    response_latency_ms: 300,
  };

  it.each([0.95, 0.7, 0.2, 0])("a match is judged whatever the confidence (%s)", async (c) => {
    const app = h.appWith("谁", c);
    const sessionId = await h.startLesson(app);
    const result = await h.turn(app, sessionId, spoken);

    expect(result).toMatchObject({
      kind: "judged",
      band: "high",
      correct: true,
      evidence_recorded: true,
      transcript: "谁",
    });
    expect(await listEvidenceBySession(handle.db, sessionId)).toHaveLength(1);
  });

  it("a first miss asks for confirmation and writes nothing, even at 0.99", async () => {
    const app = h.appWith("小殿下", 0.99);
    const sessionId = await h.startLesson(app);
    const result = await h.turn(app, sessionId, spoken);

    expect(result).toMatchObject({ kind: "confirm", band: "medium", evidence_recorded: false });
    expect(await listEvidenceBySession(handle.db, sessionId)).toHaveLength(0);
  });

  it.each([
    ["小殿下", 1, 0, 2],
    ["", 0, 0, 2],
    ["", 0, 3, 3],
  ])("%j after %i misses at rung %i drops to rung %i", async (transcript, misses, rung, next) => {
    const app = h.appWith(transcript, 0.99);
    const sessionId = await h.startLesson(app);
    const result = await h.turn(app, sessionId, {
      ...spoken,
      consecutive_misses: misses,
      fallback_level: rung,
    });

    expect(result).toMatchObject({
      kind: "fallback",
      band: "low",
      fallback_level: next,
      reason: "not_understood",
      evidence_recorded: false,
    });
    expect(await listEvidenceBySession(handle.db, sessionId)).toHaveLength(0);
  });

  it("stores the confidence as telemetry", async () => {
    const app = h.appWith("谁", 0.42);
    const sessionId = await h.startLesson(app);
    await h.turn(app, sessionId, spoken);

    const rows = await handle.db.select().from(telemetryEvents);
    const row = rows.find((r) => r.event === "stt_confidence");
    expect(row?.value).toBeCloseTo(0.42);
    expect(row?.payload).not.toHaveProperty("band");
  });

  it("STT failure degrades to rung 2 with no evidence", async () => {
    const app = h.appWith("谁", 0.95, "always");
    const sessionId = await h.startLesson(app);

    const result = await h.turn(app, sessionId, {
      mode: "voice",
      context: "verify",
      audio_base64: Buffer.from("audio").toString("base64"),
      mime_type: "audio/webm",
    });

    expect(result).toMatchObject({ kind: "fallback", fallback_level: 2 });
    expect(await listEvidenceBySession(handle.db, sessionId)).toHaveLength(0);
  });

  /** Put the stored position on group 2 word 1 (接) at text_priority. */
  async function atGroupTwoVerify(app: ReturnType<typeof h.appWith>): Promise<string> {
    const created = await h.createSession(app);
    await h.turn(app, created.session_id, { mode: "start", group_index: 1, word_index: 0 });
    await h.turn(app, created.session_id, { mode: "start", group_index: 2, word_index: 0 });
    await h.turn(app, created.session_id, { mode: "repeat_end", learner_confirmed: true });
    const position = await h.progress(app, created.session_id);
    expect(position.progress).toMatchObject({
      group_index: 2,
      word_index: 0,
      stage: "text_priority",
      current_word: "接",
    });
    return created.session_id;
  }

  it("rejects a sentence that merely contains the target (接电话 is not 接)", async () => {
    const app = h.appWith("接电话", 0.95);
    const sessionId = await atGroupTwoVerify(app);

    const result = await h.turn(app, sessionId, {
      mode: "voice",
      context: "verify",
      audio_base64: Buffer.from("audio").toString("base64"),
      mime_type: "audio/webm",
    });

    expect(result).toMatchObject({ kind: "confirm", evidence_recorded: false });
    expect(await listEvidenceBySession(handle.db, sessionId)).toHaveLength(0);
  });

  it("accepts the exact target after punctuation and modal-prefix normalization", async () => {
    const app = h.appWith("嗯，接。", 0.95);
    const sessionId = await atGroupTwoVerify(app);

    const result = await h.turn(app, sessionId, {
      mode: "voice",
      context: "verify",
      audio_base64: Buffer.from("audio").toString("base64"),
      mime_type: "audio/webm",
    });

    expect(result).toMatchObject({ kind: "judged", correct: true, evidence_recorded: true });
    const evidence = await listEvidenceBySession(handle.db, sessionId);
    expect(evidence).toHaveLength(1);
    expect(evidence[0]?.correct).toBe(true);
  });

  it("a delay phrase keeps the turn open and writes nothing (AC-18)", async () => {
    const app = h.appWith("等一下", 0.95);
    const sessionId = await h.startLesson(app);

    const result = await h.turn(app, sessionId, {
      mode: "voice",
      context: "verify",
      audio_base64: Buffer.from("audio").toString("base64"),
      mime_type: "audio/webm",
    });

    expect(result).toMatchObject({
      kind: "wait",
      reason: "delay_phrase",
      stage: "text_priority",
      evidence_recorded: false,
    });
    expect(await listEvidenceBySession(handle.db, sessionId)).toHaveLength(0);
    const stored = await findSceneProgress(handle.db, "turn-learner", PHONE_CALL_SCENE_ID);
    expect(stored?.stage).toBe("text_priority");
  });

  it("a delay phrase during repeat never leaves icon_guided (AC-18)", async () => {
    const app = h.appWith("等一下", 0.95);
    const created = await h.createSession(app);
    await h.turn(app, created.session_id, { mode: "start", group_index: 1, word_index: 0 });

    const result = await h.turn(app, created.session_id, {
      mode: "voice",
      context: "repeat",
      audio_base64: Buffer.from("audio").toString("base64"),
      mime_type: "audio/webm",
    });

    expect(result).toMatchObject({ kind: "wait", stage: "icon_guided", evidence_recorded: false });
    const stored = await findSceneProgress(handle.db, "turn-learner", PHONE_CALL_SCENE_ID);
    expect(stored?.stage).toBe("icon_guided");
  });

  it("STT failure during repeat ends the practice turn and moves on (AC-9/AC-25)", async () => {
    const app = h.appWith("接", 0.95, "always");
    const created = await h.createSession(app);
    await h.turn(app, created.session_id, { mode: "start", group_index: 1, word_index: 0 });

    const result = await h.turn(app, created.session_id, {
      mode: "voice",
      context: "repeat",
      audio_base64: Buffer.from("audio").toString("base64"),
      mime_type: "audio/webm",
    });

    expect(result).toMatchObject({
      kind: "repeat",
      stage: "text_priority",
      evidence_recorded: false,
    });
    expect(await listEvidenceBySession(handle.db, created.session_id)).toHaveLength(0);
  });
});
