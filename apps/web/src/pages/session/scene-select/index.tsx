// Scene-select module — the only file here that talks to the Bridge.
//
// Both entry paths (tap and voice) converge on `start`, so AC-2's "two paths,
// one scene" is structural rather than a promise in copy.

import { PHONE_CALL_SCENE_ID } from "@app/shared";
import { useState } from "react";
import { type CreateSessionResponse, useCreateSession } from "../../../api/sessions.ts";
import { ensureMicPermission, MIC_UNAVAILABLE_MESSAGE } from "../../../voice/mic-permission.ts";
import { useVoiceInput } from "../voice-input/index.ts";
import { SceneSelect } from "./SceneSelect.tsx";

const MIC_PERMISSION_NOTE = "我要用一下你的麦克风，才能听你说话。";

export interface SceneSelectModuleProps {
  learnerId: string;
  onStarted: (session: CreateSessionResponse) => void;
}

export function SceneSelectModule({ learnerId, onStarted }: SceneSelectModuleProps) {
  const createSession = useCreateSession(learnerId);
  const [voiceMessage, setVoiceMessage] = useState<string | null>(null);
  // Ask once at the door, not while a teaching line is playing. Denying it only
  // removes the microphone paths; the card stays available.
  const [permissionNote, setPermissionNote] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);

  const start = async (): Promise<void> => {
    if (preparing || createSession.isPending) return;
    setPreparing(true);
    setPermissionNote(MIC_PERMISSION_NOTE);
    // Let the sentence paint before the browser permission prompt takes over;
    // otherwise the learner sees an unexplained system dialog.
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const granted = await ensureMicPermission();
    setPermissionNote(null);
    if (!granted) {
      // The learner must know the tap path is still open, not just discover it
      // when the microphone silently fails later.
      setVoiceMessage(MIC_UNAVAILABLE_MESSAGE);
      await new Promise((resolve) => setTimeout(resolve, 1200));
    }
    setPreparing(false);
    createSession.mutate(PHONE_CALL_SCENE_ID, {
      onSuccess: (session) => onStarted(session),
    });
  };

  const voice = useVoiceInput({
    learnerId,
    sessionId: null,
    context: "scene_select",
    fallbackTranscript: "打电话",
    onResult: (result) => {
      // The Bridge owns the vocabulary match (shared pure function); the
      // browser only reacts to the scene id it returns.
      if (result.sceneId === PHONE_CALL_SCENE_ID) {
        setVoiceMessage(null);
        void start();
        return;
      }
      setVoiceMessage(result.message ?? "没听清，点一下卡片也行。");
    },
  });

  const requestError = createSession.error instanceof Error ? createSession.error.message : null;

  return (
    <SceneSelect
      starting={preparing || createSession.isPending}
      error={requestError}
      voiceError={voice.error ?? voiceMessage}
      micNote={permissionNote}
      listening={voice.listening}
      onSelect={() => void start()}
      onVoiceToggle={voice.toggle}
      onRetry={() => void start()}
    />
  );
}
