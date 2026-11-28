// Session page — layout and cross-module state only.
//
// The page owns three things the modules share: who the learner is, the pure
// engine state, and the local progress mirror. It fetches nothing itself: each
// module's index.tsx is the seam that talks to the Bridge.

import type { GroupIndex } from "@app/shared";
import { useEffect, useReducer, useState } from "react";
import type { SessionProgressResponse } from "../../api/sessions.ts";
import { browserStorage, getOrCreateLearnerId } from "../../lib/learner-id.ts";
import { sessionReducer } from "../../lib/session-engine.ts";
import { hydrateState, shouldPersist, toStoredProgress } from "../../lib/session-persistence.ts";
import { clearProgress, saveProgress } from "../../lib/session-progress.ts";
import { EventStreamModule } from "./event-stream/index.tsx";
import { SceneSelectModule } from "./scene-select/index.tsx";
import { SessionEndModule } from "./session-end/index.tsx";
import { SessionStageModule } from "./session-stage/index.tsx";

function toGroupIndex(value: number): GroupIndex | null {
  return value === 1 || value === 2 || value === 3 || value === 4 ? value : null;
}

/** AC-24: a stored position beyond the very first screen is resumable. */
function resumeGroupFrom(progress: {
  group_index: number;
  word_index: number;
  stage: string;
}): GroupIndex | undefined {
  const group = toGroupIndex(progress.group_index);
  if (!group) return undefined;
  const beyondStart = progress.stage !== "scene_priming" || progress.word_index > 0;
  return beyondStart ? group : undefined;
}

export function SessionPage() {
  const [storage] = useState(() => browserStorage());
  const [learnerId] = useState(() => getOrCreateLearnerId(storage));
  const [state, dispatch] = useReducer(sessionReducer, undefined, () =>
    hydrateState(storage, learnerId, Date.now()),
  );

  useEffect(() => {
    if (!shouldPersist(state)) return;
    saveProgress(storage, toStoredProgress(state, learnerId, Date.now()));
  }, [state, storage, learnerId]);

  const restart = (): void => {
    clearProgress(storage, learnerId);
    dispatch({ type: "reset", now: Date.now() });
  };

  const phase = state.phase;

  return (
    <main className="bg-neutral-bg-layout text-neutral-text-primary min-h-dvh py-md">
      <EventStreamModule
        learnerId={learnerId}
        sessionId={state.sessionId}
        onEvent={(event) => dispatch({ type: "event", event, now: Date.now() })}
        onProgress={(progress: SessionProgressResponse) => {
          const group = toGroupIndex(progress.progress.group_index);
          if (!group) return;
          dispatch({
            type: "reconcileProgress",
            groupIndex: group,
            litWords: progress.lit_words,
            strugglingWords: progress.struggling_words,
          });
        }}
      />

      {phase === "scene_select" ? (
        <SceneSelectModule
          learnerId={learnerId}
          onStarted={(session) =>
            dispatch({
              type: "startSession",
              sessionId: session.session_id,
              sceneId: session.scene_id,
              now: Date.now(),
              resumeGroup: resumeGroupFrom(session.progress),
            })
          }
        />
      ) : null}

      {phase === "resume" ||
      phase === "priming" ||
      phase === "group_intro" ||
      phase === "teaching" ||
      phase === "group_complete" ? (
        <SessionStageModule learnerId={learnerId} state={state} dispatch={dispatch} />
      ) : null}

      {phase === "summary" || phase === "recap" || phase === "done" ? (
        <SessionEndModule
          learnerId={learnerId}
          state={state}
          dispatch={dispatch}
          onRestart={restart}
        />
      ) : null}
    </main>
  );
}
