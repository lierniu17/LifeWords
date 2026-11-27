// Scene-select module — the only file here that talks to the Bridge.
//
// Both entry paths (tap and voice) converge on `start`, so AC-2's "two paths,
// one scene" is structural rather than a promise in copy.

import { PHONE_CALL_SCENE_ID } from "@app/shared";
import { useState } from "react";
import { type CreateSessionResponse, useCreateSession } from "../../../api/sessions.ts";
import { useVoiceInput } from "../voice-input/index.ts";
import { SceneSelect } from "./SceneSelect.tsx";

export interface SceneSelectModuleProps {
  learnerId: string;
  onStarted: (session: CreateSessionResponse) => void;
}

export function SceneSelectModule({ learnerId, onStarted }: SceneSelectModuleProps) {
  const createSession = useCreateSession(learnerId);
  const [voiceMessage, setVoiceMessage] = useState<string | null>(null);

  const start = (): void => {
    if (createSession.isPending) return;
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
      if (result.transcript.includes("打电话")) {
        setVoiceMessage(null);
        start();
        return;
      }
      setVoiceMessage("没听清，点一下卡片也行。");
    },
  });

  const requestError = createSession.error instanceof Error ? createSession.error.message : null;

  return (
    <SceneSelect
      starting={createSession.isPending}
      error={requestError}
      voiceError={voice.error ?? voiceMessage}
      listening={voice.listening}
      onSelect={start}
      onVoiceToggle={voice.toggle}
      onRetry={start}
    />
  );
}
