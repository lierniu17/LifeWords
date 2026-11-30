// Service layer — one teaching turn.
//
// This is the seam the page uses to make a real session *persist*: the client's
// instant UI still runs the shared judgements, but every turn that counts is
// recorded here, and `advance_stage` moves the stored position. Without this,
// mastery_evidence and session_summaries only existed in tests.
//
// Ordering is deliberate:
//   1. transcribe (voice) or take the tapped glyph;
//   2. record one append-only evidence row (verification only);
//   3. let advance_stage decide whether the unit moves (never the LLM/client);
//   4. append the tool/status events the SSE log replays.
//
// Low/medium utterances and STT failure do NOT write evidence: the learner was
// not heard, so there is no judged attempt to record (AC-17/AC-25).
import { bandFromUtterance, endsWithDelayPhrase, fallbackLevelForBand, wordAt } from "@app/shared";
import type { z } from "zod";
import type { Db } from "../db/client.ts";
import { listEvidenceBySession } from "../repositories/mastery-evidence-repository.ts";
import {
  findSceneProgress,
  type SceneProgressRecord,
  saveSceneProgress,
} from "../repositories/scene-progress-repository.ts";
import { findSession, incrementTurnCount } from "../repositories/session-repository.ts";
import type { SessionTurnInputSchema } from "../schemas/turns.ts";
import { createStubAdapters, type VoiceAdapters } from "../voice/index.ts";
import {
  appendToolEvents,
  decodeAudio,
  scriptFor,
  stateAfter,
  type TurnResult,
} from "./session-turn-support.ts";
import { advanceStage } from "./tools/advance-stage.ts";
import { recordMasteryEvidence } from "./tools/record-evidence.ts";
import { handleSpokenTurn } from "./voice-turn-service.ts";

type Input = z.infer<typeof SessionTurnInputSchema>;

export interface TurnServiceDeps {
  db: Db;
  /** The Bridge's adapter set; tests inject the scripted set. */
  voice?: VoiceAdapters;
  now?: () => Date;
}

export type TurnServiceResult =
  | { ok: true; value: TurnResult }
  | { ok: false; reason: "not_found" | "forbidden" | "invalid_state"; message: string };

export async function submitTurn(
  deps: TurnServiceDeps,
  sessionId: string,
  input: Input,
): Promise<TurnServiceResult> {
  const db = deps.db;
  const now = deps.now?.() ?? new Date();
  const context = { db, now: () => now };
  const voice = deps.voice ?? createStubAdapters();

  const session = await findSession(db, sessionId);
  if (!session) return { ok: false, reason: "not_found", message: "会话不存在" };
  if (session.learner_id !== input.learner_id) {
    return { ok: false, reason: "forbidden", message: "这个会话不属于你" };
  }
  if (session.status !== "active") {
    return { ok: false, reason: "invalid_state", message: "会话已经结束" };
  }

  const existing = await findSceneProgress(db, session.learner_id, session.scene_id);
  if (!existing) {
    return { ok: false, reason: "invalid_state", message: "还没有学习进度" };
  }
  let progress = existing;

  if (input.mode === "start") {
    const groupIndex = input.group_index ?? progress.group_index;
    const wordIndex = input.word_index ?? 0;
    const target = wordAt({ groupIndex, wordIndex });
    if (!target) {
      return { ok: false, reason: "invalid_state", message: "这个字组不存在" };
    }

    if (progress.stage === "scene_priming") {
      const advanced = await advanceStage(
        { learner_id: session.learner_id, scene_id: session.scene_id },
        context,
      );
      if (!advanced.ok) {
        return { ok: false, reason: "invalid_state", message: advanced.error.message };
      }
      progress = (await findSceneProgress(db, session.learner_id, session.scene_id)) ?? progress;
    } else if (
      progress.group_index !== groupIndex ||
      progress.word_index !== wordIndex ||
      progress.stage !== "icon_guided"
    ) {
      // AC-24 / resume: restart the group at its first word. This is a position
      // reset, not a stage transition; the evidence log stays append-only.
      await saveSceneProgress(db, {
        learnerId: session.learner_id,
        sceneId: session.scene_id,
        groupIndex,
        wordIndex,
        currentWord: target.word,
        stage: "icon_guided",
      });
      progress = (await findSceneProgress(db, session.learner_id, session.scene_id)) ?? progress;
    }

    await incrementTurnCount(db, sessionId);
    return {
      ok: true,
      value: stateAfter(progress, await listEvidenceBySession(db, sessionId)),
    };
  }

  if (input.mode === "repeat_end") {
    await incrementTurnCount(db, sessionId);
    if (progress.stage !== "icon_guided") {
      return {
        ok: true,
        value: {
          ...stateAfter(progress, await listEvidenceBySession(db, sessionId)),
          kind: "repeat",
        },
      };
    }

    const advanced = await advanceStage(
      {
        learner_id: session.learner_id,
        scene_id: session.scene_id,
        repeat_turn: {
          stt_final: true,
          learner_confirmed: input.learner_confirmed ?? true,
          waited_ms: 0,
        },
      },
      context,
    );
    if (advanced.ok) {
      progress = (await findSceneProgress(db, session.learner_id, session.scene_id)) ?? progress;
      await appendToolEvents(
        db,
        sessionId,
        [
          {
            name: "advance_stage",
            args: { learner_id: session.learner_id, scene_id: session.scene_id },
            payload: advanced.value,
          },
        ],
        "teaching",
        now.getTime(),
      );
    }
    return {
      ok: true,
      value: {
        ...stateAfter(
          progress,
          await listEvidenceBySession(db, sessionId),
          advanced.ok ? advanced.value : undefined,
        ),
        kind: "repeat",
      },
    };
  }

  if (input.mode === "tap") {
    if (progress.stage !== "text_priority" && progress.stage !== "real_interface") {
      return {
        ok: false,
        reason: "invalid_state",
        message: "现在不是听音选形的阶段",
      };
    }
    await incrementTurnCount(db, sessionId);
    return judgedTurn(
      { db, context, sessionId, learnerId: session.learner_id, sceneId: session.scene_id },
      progress,
      {
        transcript: input.selected_word,
        confidence: 1,
        band: "high",
        correct: input.selected_word === progress.current_word,
        latencyMs: input.response_latency_ms,
        fallbackLevel: input.fallback_level,
        now,
      },
    );
  }

  // mode === "voice"
  await incrementTurnCount(db, sessionId);

  if (input.context === "recap") {
    const heard = await handleSpokenTurn(
      { db, stt: voice.stt, tts: voice.tts, cache: voice.cache, llm: voice.llm },
      {
        sessionId,
        learnerId: session.learner_id,
        audio: decodeAudio(input.audio_base64, input.mime_type),
        agentScriptText: progress.current_word,
      },
    );
    if (heard.kind === "paused") {
      return {
        ok: true,
        value: {
          ...stateAfter(progress, await listEvidenceBySession(db, sessionId)),
          kind: "paused",
          reason: heard.reason,
          message: "语音服务有点慢，进度还在。",
        },
      };
    }
    if (heard.kind === "fallback") {
      return {
        ok: true,
        value: {
          ...stateAfter(progress, await listEvidenceBySession(db, sessionId)),
          kind: "fallback",
          fallback_level: 2,
          message: heard.reason,
        },
      };
    }
    return {
      ok: true,
      value: {
        ...stateAfter(progress, await listEvidenceBySession(db, sessionId)),
        kind: "recap",
        transcript: heard.transcript,
        confidence: heard.confidence,
      },
    };
  }

  const heard = await handleSpokenTurn(
    { db, stt: voice.stt, tts: voice.tts, cache: voice.cache, llm: voice.llm },
    {
      sessionId,
      learnerId: session.learner_id,
      audio: decodeAudio(input.audio_base64, input.mime_type),
      agentScriptText: scriptFor(progress, progress.scene_id),
      turnStartedAt: now.getTime() - (input.response_latency_ms ?? 0),
    },
  );

  if (heard.kind === "paused") {
    return {
      ok: true,
      value: {
        ...stateAfter(progress, await listEvidenceBySession(db, sessionId)),
        kind: "paused",
        reason: heard.reason,
        message: "语音服务有点慢，进度还在。",
      },
    };
  }

  const heardMeta =
    heard.kind === "heard"
      ? {
          transcript: heard.transcript,
          confidence: heard.confidence,
          stt_attempts: heard.stt_attempts,
          spoken_text: heard.spoken_text,
          tts_source: heard.tts_source,
        }
      : {
          stt_attempts: heard.stt_attempts,
          spoken_text: heard.spoken_text,
          tts_source: heard.tts_source,
        };

  // AC-18: a "hold on" phrase is not an answer. The turn ends without evidence,
  // without a stage move and without a fallback; the learner keeps the floor.
  if (heard.kind === "heard" && endsWithDelayPhrase(heard.transcript)) {
    return {
      ok: true,
      value: {
        ...stateAfter(progress, await listEvidenceBySession(db, sessionId)),
        ...heardMeta,
        kind: "wait",
        reason: "delay_phrase",
        message: "好，我等你。",
      },
    };
  }

  // Repeat is never judged (AC-9): whatever was heard only ends the turn. This
  // branch sits ABOVE the utterance bands and the STT-failure fallback on
  // purpose — a failed transcription during repeat must not strand the client
  // in icon_guided while the server moves on, and an unrecognised reading of a
  // practice line is not a failed verification.
  if (input.context === "repeat" || progress.stage === "icon_guided") {
    const advanced = await advanceStage(
      {
        learner_id: session.learner_id,
        scene_id: session.scene_id,
        repeat_turn: { stt_final: true, learner_confirmed: false, waited_ms: 0 },
      },
      context,
    );
    if (advanced.ok) {
      progress = (await findSceneProgress(db, session.learner_id, session.scene_id)) ?? progress;
    }
    return {
      ok: true,
      value: {
        ...stateAfter(
          progress,
          await listEvidenceBySession(db, sessionId),
          advanced.ok ? advanced.value : undefined,
        ),
        ...heardMeta,
        kind: "repeat",
        ...(heard.kind === "fallback"
          ? { reason: heard.reason, message: "我们继续，慢慢来。" }
          : {}),
      },
    };
  }

  if (heard.kind === "fallback") {
    return {
      ok: true,
      value: {
        ...stateAfter(progress, await listEvidenceBySession(db, sessionId)),
        ...heardMeta,
        kind: "fallback",
        fallback_level: 2,
        message: heard.reason,
      },
    };
  }

  // Voice verify is NOT enabled in the phase-1 UI (tap-only); never wire it to real STT
  // (single-syllable Chinese unreliable, homophones indistinguishable). Redesign as positional pointing ("左边那个" -> chosen tile), judged like a tap.
  const currentLevel = input.fallback_level ?? 0;
  const band = bandFromUtterance({
    transcript: heard.transcript,
    expected: [progress.current_word],
    consecutiveMisses: input.consecutive_misses ?? 0,
  });

  // AC-17: medium asks, low drops to rung 2. Neither is a judged attempt.
  if (band !== "high") {
    return {
      ok: true,
      value: {
        ...stateAfter(progress, await listEvidenceBySession(db, sessionId)),
        ...heardMeta,
        band,
        ...(band === "medium"
          ? { kind: "confirm" as const }
          : {
              kind: "fallback" as const,
              fallback_level: fallbackLevelForBand(band, currentLevel),
              reason: "not_understood",
            }),
      },
    };
  }

  return judgedTurn(
    { db, context, sessionId, learnerId: session.learner_id, sceneId: session.scene_id },
    progress,
    {
      transcript: heard.transcript,
      confidence: heard.confidence,
      band,
      // high means the whole utterance is the target; nothing else gets here.
      correct: true,
      latencyMs: input.response_latency_ms ?? 0,
      fallbackLevel: currentLevel,
      spokenText: heard.spoken_text,
      ttsSource: heard.tts_source,
      now,
    },
  );
}

interface JudgedInput {
  transcript: string;
  confidence?: number;
  band: "high" | "medium" | "low";
  correct: boolean;
  latencyMs: number;
  fallbackLevel: 0 | 1 | 2 | 3;
  spokenText?: string;
  ttsSource?: "live" | "cache";
  now: Date;
}

interface JudgedContext {
  db: Db;
  context: { db: Db; now: () => Date };
  sessionId: string;
  learnerId: string;
  sceneId: string;
}

async function judgedTurn(
  ctx: JudgedContext,
  progress: SceneProgressRecord,
  input: JudgedInput,
): Promise<TurnServiceResult> {
  if (progress.stage === "scene_priming") {
    return { ok: false, reason: "invalid_state", message: "铺垫阶段不记录证据" };
  }

  const recorded = await recordMasteryEvidence(
    {
      learner_id: ctx.learnerId,
      evidence: {
        session_id: ctx.sessionId,
        stage: progress.stage,
        word: progress.current_word,
        correct: input.correct,
        response_latency_ms: Math.max(0, Math.round(input.latencyMs)),
        had_fallback: input.fallbackLevel > 0,
        fallback_level: input.fallbackLevel,
        timestamp: input.now.getTime(),
      },
    },
    ctx.context,
  );
  if (!recorded.ok) {
    return {
      ok: false,
      reason: "invalid_state",
      message: recorded.error.message,
    };
  }

  const advanced = await advanceStage(
    { learner_id: ctx.learnerId, scene_id: ctx.sceneId },
    ctx.context,
  );
  const after = (await findSceneProgress(ctx.db, ctx.learnerId, ctx.sceneId)) ?? progress;
  const evidence = await listEvidenceBySession(ctx.db, ctx.sessionId);

  const status =
    advanced.ok && advanced.value.scene_complete
      ? "summary"
      : advanced.ok && advanced.value.group_complete
        ? "group_complete"
        : "teaching";

  await appendToolEvents(
    ctx.db,
    ctx.sessionId,
    [
      {
        name: "record_mastery_evidence",
        args: {
          word: progress.current_word,
          correct: input.correct,
          fallback_level: input.fallbackLevel,
        },
        payload: recorded.value,
      },
      ...(advanced.ok
        ? [
            {
              name: "advance_stage",
              args: { learner_id: ctx.learnerId, scene_id: ctx.sceneId },
              payload: advanced.value,
            },
          ]
        : []),
    ],
    status,
    input.now.getTime(),
  );

  return {
    ok: true,
    value: {
      ...stateAfter(after, evidence, advanced.ok ? advanced.value : undefined),
      kind: "judged",
      transcript: input.transcript,
      confidence: input.confidence,
      band: input.band,
      correct: input.correct,
      evidence_recorded: true,
      ...(input.spokenText ? { spoken_text: input.spokenText } : {}),
      ...(input.ttsSource ? { tts_source: input.ttsSource } : {}),
    },
  };
}

// Kept in the service's public surface for the route and tests; the
// implementations live in the support module.
export { progressPoint, sessionProgress } from "./session-turn-support.ts";
