// Service seam — session lifecycle, identity partitioning and limits
// (AC-1, AC-23 storage side, AC-27, AC-28).

import { PHONE_CALL_SCENE_ID } from "@app/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DbHandle } from "../src/db/client.ts";
import { learners, telemetryEvents } from "../src/db/schema.ts";
import { truncateAll } from "../src/repositories/test-support-repository.ts";
import { checkSessionAccess } from "../src/services/rate-limit-service.ts";
import { eventsAfter } from "../src/services/session-event-service.ts";
import { finishSession, startSession } from "../src/services/session-service.ts";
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

function start(learnerId = "learner-1", ip: string | null = "198.51.100.7") {
  return startSession(handle.db, {
    learnerId,
    sceneId: PHONE_CALL_SCENE_ID,
    ip,
  });
}

async function startOk(learnerId = "learner-1", ip: string | null = "198.51.100.7") {
  const result = await start(learnerId, ip);
  if (!result.ok) throw new Error(`startSession failed: ${result.reason}`);
  return result;
}

describe("startSession — anonymous identity (AC-1)", () => {
  it("creates a learner row and partitions sessions by the supplied id", async () => {
    const first = await startOk("device-abc");
    await finishSession(handle.db, first.session.session_id, { reason: "completed" });
    const second = await startOk("device-abc", "198.51.100.8");

    expect(first.session.learner_id).toBe("device-abc");
    expect(second.session.learner_id).toBe("device-abc");
    expect(second.session.session_id).not.toBe(first.session.session_id);

    const rows = await handle.db.select().from(learners);
    expect(rows).toHaveLength(1);
    expect(rows[0].learnerId).toBe("device-abc");
  });

  it("does not require any registration fields beyond the partition key", async () => {
    const result = await startOk("anonymous-uuid-shaped-value");
    expect(result.session.status).toBe("active");
  });

  it("stores opening events with sequential ids", async () => {
    const { session, lastEventId } = await startOk();
    const events = await eventsAfter(handle.db, session.session_id, 0);

    expect(events.map((entry) => entry.seq)).toEqual([1, 2, 3]);
    expect(events.map((entry) => entry.event.type)).toEqual(["thinking", "content", "status"]);
    expect(lastEventId).toBe(3);
  });

  it("refuses an unknown scene", async () => {
    const result = await startSession(handle.db, {
      learnerId: "learner-x",
      sceneId: "market",
      ip: null,
    });
    expect(result).toEqual({ ok: false, reason: "unknown_scene" });
  });
});

describe("rate limiting (AC-28)", () => {
  it("denies a second concurrent session for the same learner with spoken copy", async () => {
    await startOk("learner-concurrent");
    const result = await start("learner-concurrent");

    expect(result.ok).toBe(false);
    if (result.ok || result.reason !== "rate_limited") throw new Error("expected rate limit");
    expect(result.dimension).toBe("learner_concurrent_sessions");
    expect(result.message).toBe("你正在学另一个场景，先把那个学完再来。");
  });

  it("allows five daily sessions and denies the sixth", async () => {
    const learnerId = "learner-daily";
    for (let i = 0; i < 5; i++) {
      const started = await startOk(learnerId);
      const ended = await finishSession(handle.db, started.session.session_id, {
        reason: "completed",
      });
      expect(ended.ok).toBe(true);
    }

    const sixth = await start(learnerId);
    expect(sixth.ok).toBe(false);
    if (sixth.ok || sixth.reason !== "rate_limited") throw new Error("expected rate limit");
    expect(sixth.dimension).toBe("learner_daily_sessions");
    expect(sixth.message).toContain("明天再来");
  });

  it("denies the sixth concurrent session from one shared IP", async () => {
    const ip = "203.0.113.77";
    for (let i = 0; i < 5; i++) {
      await startOk(`learner-ip-${i}`, ip);
    }

    const sixth = await start("learner-ip-5", ip);
    expect(sixth.ok).toBe(false);
    if (sixth.ok || sixth.reason !== "rate_limited") throw new Error("expected rate limit");
    expect(sixth.dimension).toBe("ip_concurrent_sessions");
    expect(sixth.message.length).toBeGreaterThan(0);
  });

  it("applies the duration and turn caps per session", () => {
    const base = {
      session_id: "s",
      learner_id: "l",
      scene_id: PHONE_CALL_SCENE_ID,
      status: "active" as const,
      ip: null,
      turn_count: 0,
      last_event_seq: 0,
      started_at: Date.now(),
      ended_at: null,
    };
    expect(checkSessionAccess(base).allowed).toBe(true);

    const tooLong = checkSessionAccess({ ...base, started_at: Date.now() - 20 * 60_000 - 1 });
    expect(tooLong.allowed).toBe(false);
    if (tooLong.allowed) throw new Error("expected duration limit");
    expect(tooLong.dimension).toBe("session_duration");

    const tooManyTurns = checkSessionAccess({ ...base, turn_count: 100 });
    expect(tooManyTurns.allowed).toBe(false);
    if (tooManyTurns.allowed) throw new Error("expected turn limit");
    expect(tooManyTurns.dimension).toBe("session_turns");
  });
});

describe("finishSession — the append-only summary (AC-27)", () => {
  it("writes the summary and a done event with the lit-word set", async () => {
    const { session } = await startOk("learner-summary");
    await callTool(
      "record_mastery_evidence",
      {
        learner_id: session.learner_id,
        evidence: {
          session_id: session.session_id,
          stage: "text_priority",
          word: "谁",
          correct: true,
          response_latency_ms: 800,
          had_fallback: false,
          fallback_level: 0,
          timestamp: Date.now(),
        },
      },
      { db: handle.db },
    );

    const ended = await finishSession(handle.db, session.session_id, { reason: "completed" });
    expect(ended.ok).toBe(true);
    if (!ended.ok) return;
    expect(ended.summary).toMatchObject({
      session_id: session.session_id,
      visited_scenes: [PHONE_CALL_SCENE_ID],
      struggling_words: [],
      fallback_count: 0,
      user_choice: "completed",
      emotional_signal: "engaged",
      words_mastered: [],
    });

    const events = await eventsAfter(handle.db, session.session_id, 3);
    expect(events).toHaveLength(1);
    expect(events[0].event).toMatchObject({ type: "done", lit_words: ["谁"] });
    expect(events[0].event).not.toHaveProperty("next_options");
    expect(events[0].event).not.toHaveProperty("options");
  });

  it("records struggling words and fallback count from evidence", async () => {
    const { session } = await startOk("learner-fallback");
    for (const level of [1, 2] as const) {
      await callTool(
        "record_mastery_evidence",
        {
          learner_id: session.learner_id,
          evidence: {
            session_id: session.session_id,
            stage: "text_priority",
            word: "接",
            correct: true,
            response_latency_ms: 900,
            had_fallback: true,
            fallback_level: level,
            timestamp: Date.now(),
          },
        },
        { db: handle.db },
      );
    }

    const ended = await finishSession(handle.db, session.session_id, { reason: "completed" });
    if (!ended.ok) throw new Error("finish failed");
    expect(ended.summary.struggling_words).toEqual(["接"]);
    expect(ended.summary.fallback_count).toBe(2);
  });

  it("infers tired for an early exit and frustrated after three silence timeouts", async () => {
    const early = await startOk("learner-tired");
    const tired = await finishSession(handle.db, early.session.session_id, {
      reason: "ended_early",
      explicitFatigue: true,
    });
    if (!tired.ok) throw new Error("finish failed");
    expect(tired.summary.emotional_signal).toBe("tired");
    expect(tired.summary.user_choice).toBe("ended_early");

    const atLimit = await startOk("learner-frustrated");
    const frustrated = await finishSession(handle.db, atLimit.session.session_id, {
      reason: "time_limit",
      silenceTimeouts: 3,
    });
    if (!frustrated.ok) throw new Error("finish failed");
    expect(frustrated.summary.emotional_signal).toBe("frustrated");
  });

  it("is idempotent and does not append a second done event", async () => {
    const { session } = await startOk("learner-idempotent");
    const first = await finishSession(handle.db, session.session_id, { reason: "completed" });
    const second = await finishSession(handle.db, session.session_id, { reason: "completed" });

    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(second.alreadyEnded).toBe(true);
    expect(second.summary).toEqual(first.summary);

    const doneEvents = (await eventsAfter(handle.db, session.session_id, 0)).filter(
      (entry) => entry.event.type === "done",
    );
    expect(doneEvents).toHaveLength(1);
  });

  it("returns not_found for an unknown session", async () => {
    const result = await finishSession(handle.db, "nope", { reason: "completed" });
    expect(result).toEqual({ ok: false, reason: "not_found" });
  });
});

describe("telemetry (requirement 6)", () => {
  it("records session start/end, fallback levels and tool failures", async () => {
    const { session } = await startOk("learner-telemetry");
    await callTool(
      "get_next_scene_candidates",
      { learner_id: session.learner_id },
      {
        db: handle.db,
      },
    );
    await callTool(
      "record_mastery_evidence",
      {
        learner_id: session.learner_id,
        evidence: {
          session_id: session.session_id,
          stage: "text_priority",
          word: "谁",
          correct: false,
          response_latency_ms: 2000,
          had_fallback: true,
          fallback_level: 2,
          timestamp: Date.now(),
        },
      },
      { db: handle.db },
    );
    await finishSession(handle.db, session.session_id, { reason: "completed" });

    const rows = await handle.db.select().from(telemetryEvents);
    const names = rows.map((row) => row.event);
    expect(names).toEqual(
      expect.arrayContaining([
        "session_started",
        "session_ended",
        "fallback_level",
        "tool_call_failed",
      ]),
    );
  });
});
