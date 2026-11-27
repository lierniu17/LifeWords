// Service seam — the three tools and the locked schemas (AC-26, AC-31 support).
//
// No HTTP: this file proves the business rules and the PostgreSQL reads/writes
// behind them. Route-level concerns live in sessions*.test.ts.

import { PHONE_CALL_SCENE_ID } from "@app/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DbHandle } from "../src/db/client.ts";
import { truncateAll } from "../src/repositories/test-support-repository.ts";
import { startSession } from "../src/services/session-service.ts";
import { callTool } from "../src/services/tools/registry.ts";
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

async function newSession(learnerId = "learner-tools") {
  const result = await startSession(handle.db, {
    learnerId,
    sceneId: PHONE_CALL_SCENE_ID,
    ip: "203.0.113.9",
  });
  if (!result.ok) throw new Error(`startSession failed: ${result.reason}`);
  return result.session;
}

function call(name: string, input: unknown) {
  return callTool(name, input, { db: handle.db });
}

const TURN_ENDED = { stt_final: true, learner_confirmed: false, waited_ms: 0 };

type TestSession = Awaited<ReturnType<typeof newSession>>;

/** advance_stage with a finished repeat turn by default (ignored outside icon_guided). */
function advance(
  session: TestSession,
  repeatTurn: { stt_final: boolean; learner_confirmed: boolean; waited_ms: number } = TURN_ENDED,
) {
  return call("advance_stage", {
    learner_id: session.learner_id,
    scene_id: session.scene_id,
    repeat_turn: repeatTurn,
  });
}

function evidence(sessionId: string, overrides: Record<string, unknown> = {}) {
  return {
    session_id: sessionId,
    stage: "text_priority",
    word: "谁",
    correct: true,
    response_latency_ms: 1200,
    had_fallback: false,
    fallback_level: 0,
    timestamp: 1_700_000_000_000,
    ...overrides,
  };
}

async function record(
  learnerId: string,
  sessionId: string,
  overrides: Record<string, unknown> = {},
) {
  return call("record_mastery_evidence", {
    learner_id: learnerId,
    evidence: evidence(sessionId, overrides),
  });
}

describe("search_scene_assets", () => {
  it("returns the stage's assets for a word, in deterministic order", async () => {
    const first = await call("search_scene_assets", {
      scene_id: PHONE_CALL_SCENE_ID,
      stage: "icon_guided",
      target_word: "谁",
    });
    const second = await call("search_scene_assets", {
      scene_id: PHONE_CALL_SCENE_ID,
      stage: "icon_guided",
      target_word: "谁",
    });

    expect(first.ok).toBe(true);
    if (!first.ok || !second.ok) throw new Error("search failed");
    expect(first.value).toEqual(second.value);
    const assets = (first.value as { assets: { asset_id: string; asset_type: string }[] }).assets;
    expect(assets.map((asset) => asset.asset_id)).toEqual([
      "asset_image_word_谁",
      "asset_audio_word_谁",
    ]);
  });

  it("returns the real screenshot for real_interface", async () => {
    const result = await call("search_scene_assets", {
      scene_id: PHONE_CALL_SCENE_ID,
      stage: "real_interface",
      target_word: "话",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const assets = (result.value as { assets: { asset_id: string }[] }).assets;
    expect(assets.map((asset) => asset.asset_id)).toContain("asset_ui_screenshot_话");
  });

  it("rejects an unknown scene", async () => {
    const result = await call("search_scene_assets", {
      scene_id: "market",
      stage: "icon_guided",
      target_word: "谁",
    });
    expect(result).toMatchObject({ ok: false, error: { code: "unknown_scene" } });
  });
});

describe("record_mastery_evidence", () => {
  it("writes one row and returns a LearnerState summary", async () => {
    const session = await newSession();

    const result = await record(session.learner_id, session.session_id, {
      correct: true,
      response_latency_ms: 900,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const value = result.value as {
      learner_id: string;
      state: {
        mastered_words: string[];
        lit_words: string[];
        evidence_count: number;
        scene_progress: { stage: string } | null;
      };
    };
    expect(value.learner_id).toBe(session.learner_id);
    expect(value.state.mastered_words).toEqual([]);
    expect(value.state.lit_words).toEqual(["谁"]);
    expect(value.state.evidence_count).toBe(1);
    expect(value.state.scene_progress?.stage).toBe("scene_priming");
  });

  it("refuses evidence for a session that belongs to another learner", async () => {
    const session = await newSession("learner-a");
    const result = await record("learner-b", session.session_id);
    expect(result).toMatchObject({ ok: false, error: { code: "learner_session_mismatch" } });
  });

  it("refuses scene_priming evidence at the schema boundary (AC-26)", async () => {
    const session = await newSession();
    const result = await record(session.learner_id, session.session_id, {
      stage: "scene_priming",
    });
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_input" } });
  });

  it("refuses had_fallback and fallback_level that disagree", async () => {
    const session = await newSession();
    const result = await record(session.learner_id, session.session_id, {
      had_fallback: false,
      fallback_level: 2,
    });
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_input" } });
  });

  it("refuses a word outside the phase-1 content set", async () => {
    const session = await newSession();
    const result = await record(session.learner_id, session.session_id, { word: "猫" });
    expect(result).toMatchObject({ ok: false, error: { code: "unknown_word" } });
  });

  it("tracks lit and struggling words through the shared lookups", async () => {
    const session = await newSession();
    await record(session.learner_id, session.session_id, {
      word: "接",
      had_fallback: true,
      fallback_level: 1,
    });
    await record(session.learner_id, session.session_id, {
      word: "接",
      had_fallback: true,
      fallback_level: 2,
    });

    const result = await record(session.learner_id, session.session_id, {
      word: "妈",
      correct: true,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const state = (result.value as { state: { struggling_words: string[]; lit_words: string[] } })
      .state;
    expect(state.struggling_words).toEqual(["接"]);
    expect(state.lit_words).toContain("妈");
  });
});

describe("advance_stage", () => {
  it("enters icon_guided from scene_priming and text_priority from icon_guided", async () => {
    const session = await newSession();

    const entry = await advance(session);
    expect(entry.ok).toBe(true);
    if (!entry.ok) return;
    expect(entry.value).toMatchObject({
      stage: "icon_guided",
      group_index: 1,
      word_index: 0,
      next_unit: { stage: "icon_guided" },
    });

    const teaching = await advance(session);
    expect(teaching.ok).toBe(true);
    if (!teaching.ok) return;
    expect(teaching.value).toMatchObject({ stage: "text_priority" });
  });

  const endedRepeatTurns = [
    ["STT final", { stt_final: true, learner_confirmed: false, waited_ms: 0 }],
    ["learner confirmation", { stt_final: false, learner_confirmed: true, waited_ms: 0 }],
    ["the 15s cap", { stt_final: false, learner_confirmed: false, waited_ms: 15_000 }],
  ] as const;

  for (const [label, repeatTurn] of endedRepeatTurns) {
    it(`leaves icon_guided when the repeat turn ends via ${label}`, async () => {
      const session = await newSession();
      await advance(session); // scene_priming -> icon_guided
      const result = await advance(session, repeatTurn);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value).toMatchObject({ stage: "text_priority" });
    });
  }

  it("refuses to leave icon_guided while the repeat turn is still in progress", async () => {
    const session = await newSession();
    await advance(session);

    const inProgress = await advance(session, {
      stt_final: false,
      learner_confirmed: false,
      waited_ms: 14_999,
    });
    expect(inProgress).toMatchObject({
      ok: false,
      error: { code: "repeat_turn_not_finished" },
    });

    const missing = await call("advance_stage", {
      learner_id: session.learner_id,
      scene_id: session.scene_id,
    });
    expect(missing).toMatchObject({
      ok: false,
      error: { code: "repeat_turn_not_finished" },
    });
  });

  it("refuses to leave text_priority after only one correct answer (AC-11)", async () => {
    const session = await newSession();
    await advance(session);
    await advance(session);
    await record(session.learner_id, session.session_id, { correct: true });

    const result = await advance(session);
    expect(result).toMatchObject({ ok: false, error: { code: "verification_not_passed" } });
  });

  it("advances to real_interface after two correct, the last without fallback", async () => {
    const session = await newSession();
    await advance(session);
    await advance(session);
    await record(session.learner_id, session.session_id, {
      correct: true,
      had_fallback: true,
      fallback_level: 1,
    });
    await record(session.learner_id, session.session_id, { correct: true, had_fallback: false });

    const result = await advance(session);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatchObject({
      stage: "real_interface",
      next_unit: { stage: "real_interface" },
      transition: { from: "text_priority", to: "real_interface" },
    });
  });

  it("rolls over to the next word after real_interface verification", async () => {
    const session = await newSession();
    await advance(session);
    await advance(session);
    await record(session.learner_id, session.session_id, {});
    await record(session.learner_id, session.session_id, {});
    await advance(session);
    await record(session.learner_id, session.session_id, { stage: "real_interface" });
    await record(session.learner_id, session.session_id, { stage: "real_interface" });

    const result = await advance(session);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatchObject({
      stage: "icon_guided",
      word_index: 1,
      word_complete: true,
      struggling_word: null,
      next_unit: { stage: "icon_guided" },
    });
  });

  it("marks an exhausted ladder struggling and continues with the next word (AC-16)", async () => {
    const session = await newSession();
    await advance(session);
    await advance(session);
    await record(session.learner_id, session.session_id, {
      correct: false,
      had_fallback: true,
      fallback_level: 3,
    });

    const result = await advance(session);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatchObject({
      word_complete: true,
      struggling_word: "谁",
      word_index: 1,
    });
  });
});

describe("tool registry", () => {
  it("rejects an unregistered tool name (AC-31 trajectory assertion)", async () => {
    const result = await call("get_next_scene_candidates", {
      learner_id: "any",
    });
    expect(result).toMatchObject({
      ok: false,
      name: "get_next_scene_candidates",
      error: { code: "unregistered_tool" },
    });
  });

  it("rejects malformed input before any handler runs", async () => {
    const result = await call("advance_stage", { learner_id: "", scene_id: "" });
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_input" } });
  });
});
