// Session page — layout and cross-module state only.
//
// The page owns three things the modules share: who the learner is, the pure
// engine state, and the local progress mirror. It fetches nothing itself: each
// module's index.tsx is the seam that talks to the Bridge.

import { useEffect, useReducer, useState } from "react";
import { browserStorage, getOrCreateLearnerId } from "../../lib/learner-id.ts";
import { sessionReducer } from "../../lib/session-engine.ts";
import { hydrateState, shouldPersist, toStoredProgress } from "../../lib/session-persistence.ts";
import { clearProgress, saveProgress } from "../../lib/session-progress.ts";
import { EventStreamModule } from "./event-stream/index.tsx";
import { SceneSelectModule } from "./scene-select/index.tsx";
import { SessionEndModule } from "./session-end/index.tsx";
import { SessionStageModule } from "./session-stage/index.tsx";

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
