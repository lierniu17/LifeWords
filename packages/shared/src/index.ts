// The cross-tier contract — types AND the teaching judgements that both tiers
// must agree on.
//
// ADR 0002 puts the judgement functions here rather than in apps/api: the same
// transition/lit/fallback logic runs in the browser (for instant UI feedback)
// and on the Bridge (for persistence), and one implementation cannot disagree
// with itself.
//
// This package stays free of runtime dependencies, React and node builtins.

export * from "./candidates.ts";
export * from "./content.ts";
export * from "./fallback.ts";
export * from "./familiarity.ts";
export * from "./limits.ts";
export * from "./repeat-turn.ts";
export * from "./spoken-answer.ts";
export * from "./stage.ts";
export * from "./stop-intent.ts";
export * from "./summary.ts";
export * from "./turn-taking.ts";
export * from "./types.ts";
export * from "./utterance-match.ts";
export * from "./verification.ts";
export * from "./voice.ts";
export * from "./voice-command.ts";
