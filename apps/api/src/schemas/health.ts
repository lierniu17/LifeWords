// Schemas layer — the health probe's contract.
//
// One Zod definition produces runtime validation, the TS type and the OpenAPI
// entry, so the documented shape cannot drift from the enforced one.

import { z } from "@hono/zod-openapi";

export const HealthSchema = z
  .object({
    ok: z.boolean().openapi({ example: true }),
    // An enum rather than a boolean so a later dependency (a queue, object
    // storage) can add its own field without changing what `db` means.
    db: z.enum(["ok", "error"]).openapi({ example: "ok" }),
    // The running build's version. ADR 0004's post-release check reads this to
    // confirm which image is actually serving traffic.
    version: z.string().openapi({ example: "0.1.0" }),
  })
  .openapi("Health");

export type Health = z.infer<typeof HealthSchema>;
