// The connection strip (wireframe S6, screens 1 and 2).
//
// While the stream is reconnecting the learner sees one sentence, not a blank
// screen and not an error code. The strip is also the spoken equivalent: the
// Banner carries data-voice-cue, so the change is audible, not only visual.

import type { ConnectionState } from "../../../api/sessions.ts";
import { Banner } from "../../../components/basics/Banner/Banner.tsx";

export interface EventStreamProps {
  connection: ConnectionState;
}

export function EventStream({ connection }: EventStreamProps) {
  if (connection === "online") return null;

  return (
    <div className="mx-auto w-full max-w-[1200px] px-md pb-sm">
      <Banner variant="offline" message="网络不太好，正在接着来…" />
    </div>
  );
}
