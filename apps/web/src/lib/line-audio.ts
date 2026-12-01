// Provider-voiced audio for scripted lines, fetched from the Bridge.
//
// Lines repeat constantly ("很好", "再听一遍"), so each is fetched once and kept
// in memory. Two rules keep stub mode cheap and failures harmless:
//   * the first "no provider voice" answer (null) latches: the Bridge is a stub
//     for the whole page lifetime, so no further line is requested;
//   * a thrown request is NOT remembered: the caller falls back to the browser
//     voice for that line, and the next attempt asks again.
// The fetcher is injected so these rules are testable without HTTP.

export type LineAudioFetcher = (text: string) => Promise<Blob | null>;

export interface LineAudioLoader {
  /** Resolves to null whenever the caller should speak the line itself. */
  load(text: string): Promise<Blob | null>;
}

export const LINE_AUDIO_LIMIT = 64;

export function createLineAudioLoader(
  fetcher: LineAudioFetcher,
  limit = LINE_AUDIO_LIMIT,
): LineAudioLoader {
  const entries = new Map<string, Promise<Blob | null>>();
  let unavailable = false;

  return {
    load(text) {
      if (unavailable) return Promise.resolve(null);
      const known = entries.get(text);
      if (known) return known;

      const pending = fetcher(text).then(
        (audio) => {
          if (audio === null) {
            unavailable = true;
            entries.clear();
          }
          return audio;
        },
        () => {
          entries.delete(text);
          return null;
        },
      );
      const oldest = entries.keys().next().value;
      if (entries.size >= limit && oldest !== undefined) entries.delete(oldest);
      entries.set(text, pending);
      return pending;
    },
  };
}
