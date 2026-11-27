import { describe, expect, it } from "vitest";
import { getOrCreateLearnerId, type KeyValueStorage, LEARNER_ID_KEY } from "./learner-id.ts";

function memoryStorage(seed: Record<string, string> = {}): KeyValueStorage & {
  read(): Record<string, string>;
} {
  const data = new Map(Object.entries(seed));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    read: () => Object.fromEntries(data),
  };
}

describe("AC-1 anonymous learner_id", () => {
  it("creates a uuid on first open and persists it", () => {
    const storage = memoryStorage();
    const id = getOrCreateLearnerId(storage, () => "uuid-first");

    expect(id).toBe("uuid-first");
    expect(storage.read()).toEqual({ [LEARNER_ID_KEY]: "uuid-first" });
  });

  it("reuses the stored id on every later open (refresh keeps identity)", () => {
    const storage = memoryStorage({ [LEARNER_ID_KEY]: "uuid-stored" });
    let generated = 0;
    const id = getOrCreateLearnerId(storage, () => {
      generated += 1;
      return `uuid-${generated}`;
    });

    expect(id).toBe("uuid-stored");
    expect(generated).toBe(0);
  });

  it("replaces an empty stored value rather than sending an empty identity", () => {
    const storage = memoryStorage({ [LEARNER_ID_KEY]: "   " });
    const id = getOrCreateLearnerId(storage, () => "uuid-replacement");

    expect(id).toBe("uuid-replacement");
    expect(storage.read()[LEARNER_ID_KEY]).toBe("uuid-replacement");
  });
});
