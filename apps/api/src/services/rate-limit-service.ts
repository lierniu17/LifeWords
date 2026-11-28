// Service layer — identity-partitioned rate limiting (AC-28, PRD 4.5/13.1).
//
// Counts are read from PostgreSQL (`rate_limit_counters`), so a Bridge restart
// does not hand everyone a fresh allowance. Concurrency is derived from the
// sessions table and mirrored into the counters table: a never-ended session
// ages out at the duration cap instead of blocking the learner forever.
//
// The decisions themselves are pure functions in @app/shared; this module only
// supplies counts and performs the atomic reservations.

import type { RateLimitDecision } from "@app/shared";
import {
  assessSceneIntentAttempt,
  assessSessionDuration,
  assessSessionStart,
  assessSessionTurns,
  RATE_LIMIT_MESSAGES,
  RATE_LIMITS,
} from "@app/shared";
import type { Db } from "../db/client.ts";
import {
  type CounterKey,
  decrementCounter,
  incrementCounter,
  readCounter,
  setCounter,
} from "../repositories/rate-limit-repository.ts";
import { countActiveSessions, type SessionRecord } from "../repositories/session-repository.ts";

/** UTC day bucket. The product has no timezone requirement yet; document if it changes. */
export function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function dailyBucket(scope: "learner" | "ip", value: string, windowKey: string): CounterKey {
  return {
    bucket: `daily:${scope}:${value}:${windowKey}`,
    scope,
    scopeValue: value,
    metric: "daily_sessions",
    windowKey,
  };
}

function concurrentBucket(scope: "learner" | "ip", value: string): CounterKey {
  return {
    bucket: `concurrent:${scope}:${value}`,
    scope,
    scopeValue: value,
    metric: "concurrent_sessions",
    windowKey: "current",
  };
}

/**
 * Reserve capacity for a new session. On a refusal nothing is incremented —
 * the reservation that crossed the line is rolled back.
 */
export async function checkSessionStart(
  db: Db,
  input: { learnerId: string; ip: string | null; now?: Date },
): Promise<RateLimitDecision> {
  const now = input.now ?? new Date();
  const since = new Date(now.getTime() - RATE_LIMITS.sessionDurationMs);
  const windowKey = dayKey(now);

  const learnerActive = await countActiveSessions(db, { learnerId: input.learnerId }, since);
  const ipActive = input.ip ? await countActiveSessions(db, { ip: input.ip }, since) : 0;
  const learnerToday = await readCounter(
    db,
    dailyBucket("learner", input.learnerId, windowKey).bucket,
  );
  const ipToday = input.ip
    ? await readCounter(db, dailyBucket("ip", input.ip, windowKey).bucket)
    : 0;

  const decision = assessSessionStart({ learnerActive, learnerToday, ipActive, ipToday });

  await setCounter(db, concurrentBucket("learner", input.learnerId), learnerActive);
  if (input.ip) await setCounter(db, concurrentBucket("ip", input.ip), ipActive);

  if (!decision.allowed) return decision;

  // Atomic race guard: two simultaneous starts may both see "one below". The
  // loser rolls its own reservation back.
  const learnerKey = dailyBucket("learner", input.learnerId, windowKey);
  const learnerCount = await incrementCounter(db, learnerKey);
  if (learnerCount > RATE_LIMITS.learnerDailySessions) {
    await decrementCounter(db, learnerKey.bucket);
    return {
      allowed: false,
      dimension: "learner_daily_sessions",
      message: RATE_LIMIT_MESSAGES.learner_daily_sessions,
    };
  }

  if (input.ip) {
    const ipKey = dailyBucket("ip", input.ip, windowKey);
    const ipCount = await incrementCounter(db, ipKey);
    if (ipCount > RATE_LIMITS.ipDailySessions) {
      await decrementCounter(db, ipKey.bucket);
      await decrementCounter(db, learnerKey.bucket);
      return {
        allowed: false,
        dimension: "ip_daily_sessions",
        message: RATE_LIMIT_MESSAGES.ip_daily_sessions,
      };
    }
  }

  return { allowed: true };
}

/** Mirror the derived concurrency numbers after a create/end. */
export async function reconcileConcurrency(
  db: Db,
  input: { learnerId: string; ip: string | null; now?: Date },
): Promise<void> {
  const since = new Date((input.now ?? new Date()).getTime() - RATE_LIMITS.sessionDurationMs);
  const learnerActive = await countActiveSessions(db, { learnerId: input.learnerId }, since);
  await setCounter(db, concurrentBucket("learner", input.learnerId), learnerActive);
  if (input.ip) {
    const ipActive = await countActiveSessions(db, { ip: input.ip }, since);
    await setCounter(db, concurrentBucket("ip", input.ip), ipActive);
  }
}

/**
 * Reserve one pre-session voice attempt for this IP.
 *
 * No IP header in local development means no shared bucket to protect — the
 * same fallback the session-start limiter uses. The reservation is atomic and
 * rolled back on refusal, so the stored count stays at the admitted number.
 */
export async function checkSceneIntentLimit(
  db: Db,
  input: { ip: string | null; now?: Date },
): Promise<RateLimitDecision> {
  if (!input.ip) return { allowed: true };

  const windowKey = dayKey(input.now ?? new Date());
  const key: CounterKey = {
    bucket: `daily:ip:${input.ip}:${windowKey}:scene_intent`,
    scope: "ip",
    scopeValue: input.ip,
    metric: "scene_intent",
    windowKey,
  };

  const count = await incrementCounter(db, key);
  const decision = assessSceneIntentAttempt(count);
  if (!decision.allowed) await decrementCounter(db, key.bucket);
  return decision;
}

/** Duration and turn caps are per session, not cumulative (PRD 4.5). */
export function checkSessionAccess(session: SessionRecord, now = new Date()): RateLimitDecision {
  const duration = assessSessionDuration(now.getTime() - session.started_at);
  if (!duration.allowed) return duration;
  return assessSessionTurns(session.turn_count);
}
