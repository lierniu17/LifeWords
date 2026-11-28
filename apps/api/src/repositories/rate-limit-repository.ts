// Repository layer — persistent rate-limit counters.
//
// The increment is a single atomic upsert so two simultaneous requests cannot
// both observe the old value and both pass. A denied request decrements what it
// just reserved, leaving the stored count at the real number of admitted
// sessions.

import { eq, sql } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { rateLimitCounters } from "../db/schema.ts";

export interface CounterKey {
  bucket: string;
  /** learner | ip */
  scope: "learner" | "ip";
  scopeValue: string;
  /** daily_sessions | concurrent_sessions | scene_intent */
  metric: "daily_sessions" | "concurrent_sessions" | "scene_intent";
  windowKey: string;
}

export async function incrementCounter(db: Db, key: CounterKey): Promise<number> {
  const [row] = await db
    .insert(rateLimitCounters)
    .values({
      bucket: key.bucket,
      scope: key.scope,
      scopeValue: key.scopeValue,
      metric: key.metric,
      windowKey: key.windowKey,
      count: 1,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: rateLimitCounters.bucket,
      set: {
        count: sql`${rateLimitCounters.count} + 1`,
        updatedAt: new Date(),
      },
    })
    .returning({ count: rateLimitCounters.count });
  return row?.count ?? 0;
}

/** Undo a reservation that turned out to exceed the limit. */
export async function decrementCounter(db: Db, bucket: string): Promise<void> {
  await db
    .update(rateLimitCounters)
    .set({
      count: sql`greatest(${rateLimitCounters.count} - 1, 0)`,
      updatedAt: new Date(),
    })
    .where(eq(rateLimitCounters.bucket, bucket));
}

/** Mirror a derived count (concurrency comes from `sessions`). */
export async function setCounter(db: Db, key: CounterKey, count: number): Promise<void> {
  await db
    .insert(rateLimitCounters)
    .values({
      bucket: key.bucket,
      scope: key.scope,
      scopeValue: key.scopeValue,
      metric: key.metric,
      windowKey: key.windowKey,
      count,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: rateLimitCounters.bucket,
      set: { count, updatedAt: new Date() },
    });
}

export async function readCounter(db: Db, bucket: string): Promise<number> {
  const [row] = await db
    .select({ count: rateLimitCounters.count })
    .from(rateLimitCounters)
    .where(eq(rateLimitCounters.bucket, bucket))
    .limit(1);
  return row?.count ?? 0;
}
