import { describe, expect, it } from "vitest";
import type { KeyValueStorage } from "./learner-id.ts";
import {
  clearProgress,
  loadProgress,
  parseProgress,
  progressKey,
  type StoredProgress,
  saveProgress,
} from "./session-progress.ts";

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

const sample: StoredProgress = {
  learnerId: "learner-1",
  sessionId: "session-1",
  sceneId: "phone_call_incoming",
  groupIndex: 2,
  wordIndex: 1,
  stage: "text_priority",
  phase: "teaching",
  litWords: ["谁"],
  strugglingWords: [],
  endReason: null,
  startedAt: 1_000,
  updatedAt: 2_000,
};

describe("AC-24 local resume mirror", () => {
  it("round-trips a record per learner", () => {
    const storage = memoryStorage();
    saveProgress(storage, sample);

    expect(storage.getItem(progressKey("learner-1"))).toBe(JSON.stringify(sample));
    expect(loadProgress(storage, "learner-1")).toEqual(sample);
    expect(loadProgress(storage, "another-learner")).toBeNull();
  });

  it("treats a corrupted record as no progress instead of throwing", () => {
    expect(parseProgress("{not json")).toBeNull();
    expect(parseProgress(JSON.stringify({ ...sample, groupIndex: 9 }))).toBeNull();
    expect(parseProgress(JSON.stringify({ ...sample, litWords: "谁" }))).toBeNull();
    expect(parseProgress(null)).toBeNull();
  });

  it("clears a record by writing an empty value", () => {
    const storage = memoryStorage();
    saveProgress(storage, sample);
    clearProgress(storage, "learner-1");
    expect(loadProgress(storage, "learner-1")).toBeNull();
  });
});
