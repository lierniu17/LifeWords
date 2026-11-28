// Route/test seam — AC-31 says a backend test must run the evaluation script.
//
// It runs against the same throwaway database as the rest of the API suite and
// asserts the trajectory checks pass, not a model's prose.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runEvalSuite } from "../../../tests/evals/runner.ts";
import type { DbHandle } from "../src/db/client.ts";
import { connectTestDb } from "./test-database.ts";

let handle: DbHandle;

beforeAll(() => {
  handle = connectTestDb();
});

afterAll(async () => {
  await handle.close();
});

describe("scene evaluation set (AC-31)", () => {
  it("runs at least 15 normal/perturbed/adversarial cases and passes every trajectory assertion", async () => {
    const report = await runEvalSuite({ db: handle.db });

    expect(report.totals.cases).toBeGreaterThanOrEqual(15);
    expect(report.totals.failed).toBe(0);
    expect(report.totals.byCategory.normal).toBeGreaterThan(0);
    expect(report.totals.byCategory.perturbed).toBeGreaterThan(0);
    expect(report.totals.byCategory.adversarial).toBeGreaterThan(0);
    expect(report.passK).toMatchObject({
      status: "pending_real_voice_pipeline",
      value: null,
    });
  }, 120_000);
});
