// One IP extraction rule for every public endpoint that counts by IP.
//
// Behind a trusted proxy this is the caller's address. Local development has no
// header, and the IP dimension is skipped rather than bucketing everyone into
// "unknown".

import type { Context } from "hono";

export function clientIp(c: Context): string | null {
  const forwarded = c.req.header("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return c.req.header("x-real-ip") ?? null;
}
