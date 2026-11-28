// Rate limits — the four dimensions from PRD 13.1, as pure table lookups.
//
// PRD 13.1 values are ESTIMATES ("试点后调整"). They live here as placeholders
// so the browser can explain a limit and the Bridge can enforce it from one
// source; calibrating them later changes numbers, not code structure.
//
// The decision functions take counts, not database rows. That is what lets the
// whole matrix be enumerated in a fast node test (test seam ①), while the
// service layer only supplies counts read from PostgreSQL.

export const RATE_LIMITS = {
  /** One person studies one scene at a time. */
  learnerConcurrentSessions: 1,
  /** Normal use is 1–2 a day; five leaves room for retries. */
  learnerDailySessions: 5,
  /** A class, community centre or family may share one egress IP. */
  ipConcurrentSessions: 5,
  ipDailySessions: 30,
  /** PRD 13.1: the 20-minute session cap. */
  sessionDurationMs: 20 * 60_000,
  /** PRD 13.1: 100 learner turns per session. */
  sessionTurns: 100,
  /**
   * Pre-session voice attempts per IP per day. PLACEHOLDER: the provider is not
   * chosen and PRD 13.1 does not name this dimension. It exists so a public
   * link cannot turn into an unlimited STT spend; calibrate with real traffic.
   */
  ipSceneIntentPerDay: 60,
} as const;

export type RateLimitDimension =
  | "learner_concurrent_sessions"
  | "learner_daily_sessions"
  | "ip_concurrent_sessions"
  | "ip_daily_sessions"
  | "session_duration"
  | "session_turns"
  | "ip_scene_intent";

/**
 * Voice-friendly copy (AC-28). This is what the speaker says; the HTTP status
 * and the machine-readable dimension stay in the response body for the client,
 * never as the thing the learner sees.
 */
export const RATE_LIMIT_MESSAGES: Readonly<Record<RateLimitDimension, string>> = {
  learner_concurrent_sessions: "你正在学另一个场景，先把那个学完再来。",
  learner_daily_sessions: "今天学得够多了，明天再来。",
  ip_concurrent_sessions: "现在这里已经有人在学了，过一会儿再来。",
  ip_daily_sessions: "今天这里学得够多了，明天再来。",
  session_duration: "今天先学到这儿，休息一下吧。",
  session_turns: "今天先学到这儿，休息一下吧。",
  ip_scene_intent: "今天语音用得有点多，先点一下卡片吧。",
};

export type RateLimitDecision =
  | { allowed: true }
  | {
      allowed: false;
      dimension: RateLimitDimension;
      /** Friendly, spoken to the learner — never an error code. */
      message: string;
    };

export interface SessionStartCounts {
  /** Learner's sessions still within the time cap and not ended. */
  learnerActive: number;
  /** Learner's sessions started today (local-day bucket supplied by caller). */
  learnerToday: number;
  ipActive: number;
  ipToday: number;
}

/**
 * Evaluate the two session-count dimensions simultaneously.
 *
 * Order is deliberate: the learner's own limits come first, because "you are
 * already studying" is more actionable than "this network is busy".
 */
export function assessSessionStart(counts: SessionStartCounts): RateLimitDecision {
  if (counts.learnerActive >= RATE_LIMITS.learnerConcurrentSessions) {
    return deny("learner_concurrent_sessions");
  }
  if (counts.learnerToday >= RATE_LIMITS.learnerDailySessions) {
    return deny("learner_daily_sessions");
  }
  if (counts.ipActive >= RATE_LIMITS.ipConcurrentSessions) {
    return deny("ip_concurrent_sessions");
  }
  if (counts.ipToday >= RATE_LIMITS.ipDailySessions) {
    return deny("ip_daily_sessions");
  }
  return { allowed: true };
}

/** PRD 13.1 / AC-22: at 20 minutes the session must wrap up, not hard-cut. */
export function assessSessionDuration(elapsedMs: number): RateLimitDecision {
  if (elapsedMs >= RATE_LIMITS.sessionDurationMs) return deny("session_duration");
  return { allowed: true };
}

/** `completedTurns` is the count BEFORE the turn about to start. */
export function assessSessionTurns(completedTurns: number): RateLimitDecision {
  if (completedTurns >= RATE_LIMITS.sessionTurns) return deny("session_turns");
  return { allowed: true };
}

/**
 * Pre-session voice attempts, per IP per day.
 *
 * `attemptsToday` is the count INCLUDING the attempt being admitted, because
 * the repository reservation increments atomically before this check. The
 * caller rolls the reservation back when this returns a refusal.
 */
export function assessSceneIntentAttempt(attemptsToday: number): RateLimitDecision {
  if (attemptsToday > RATE_LIMITS.ipSceneIntentPerDay) return deny("ip_scene_intent");
  return { allowed: true };
}

function deny(dimension: RateLimitDimension): RateLimitDecision {
  return { allowed: false, dimension, message: RATE_LIMIT_MESSAGES[dimension] };
}
