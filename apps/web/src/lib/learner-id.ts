// Anonymous device identity (AC-1).
//
// The learner_id is a partition key, not a credential: it is generated once and
// kept in local storage, and every request carries it. There is deliberately no
// login surface anywhere in the app, so losing the key simply means starting
// over as a new device — an accepted phase-1 trade-off (PRD §2).

export const LEARNER_ID_KEY = "lifewords.learner_id.v1";

/** The tiny slice of the Storage API this module needs, so tests can inject one. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function randomUuid(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID();

  // Fallback for browsers without randomUUID. Not cryptographic, but the id is
  // a partition key rather than a secret.
  const bytes = new Uint8Array(16);
  if (cryptoApi?.getRandomValues) {
    cryptoApi.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index++) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] ?? 0) & 0x0f;
  bytes[6] = (bytes[6] ?? 0) | 0x40;
  bytes[8] = (bytes[8] ?? 0) & 0x3f;
  bytes[8] = (bytes[8] ?? 0) | 0x80;

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Read the stored id, or create and persist one on first open.
 *
 * The generator is injectable so tests get a stable value without touching
 * crypto; production passes the real UUID.
 */
export function getOrCreateLearnerId(
  storage: KeyValueStorage,
  generate: () => string = randomUuid,
): string {
  const existing = storage.getItem(LEARNER_ID_KEY);
  if (existing && existing.trim().length > 0) return existing.trim();

  const created = generate();
  storage.setItem(LEARNER_ID_KEY, created);
  return created;
}

/** localStorage when available; an in-memory fallback for tests and SSR. */
export function browserStorage(): KeyValueStorage {
  try {
    if (typeof localStorage !== "undefined") return localStorage;
  } catch {
    // Access to localStorage can throw in a locked-down iframe.
  }
  const memory = new Map<string, string>();
  return {
    getItem: (key) => memory.get(key) ?? null,
    setItem: (key, value) => {
      memory.set(key, value);
    },
  };
}
