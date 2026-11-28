// One permission request at the door (AC-2 UX).
//
// Asking while a teaching line is already playing interrupts the learner with a
// browser prompt they cannot interpret. The scene-picker asks once, right after
// the card is chosen and before priming starts; denying it only disables the
// microphone paths, never the tap paths.
//
// The stream is acquired through the shared manager and released immediately:
// the browser caches the grant, so the later recorder/barge-in calls do not
// prompt again.

import { acquireMicStream, releaseMicStream } from "./capture.ts";

/** Spoken/visible fallback whenever the microphone is unavailable (AC-25 UX). */
export const MIC_UNAVAILABLE_MESSAGE = "没有麦克风也能点字学";

/** Resolve true when the browser granted (or already had) microphone access. */
export async function ensureMicPermission(): Promise<boolean> {
  try {
    await acquireMicStream();
    releaseMicStream();
    return true;
  } catch {
    return false;
  }
}
