// Microphone capture — one short recording, held in memory only.
//
// Raw audio never leaves this function's caller except as the request body of a
// single turn, and is never written anywhere (AC-29). Whatever
// container MediaRecorder negotiated is converted to 16 kHz WAV before upload.

import { toWav16k } from "./wav.ts";

export type VoiceCaptureErrorCode = "unsupported" | "denied" | "empty";

export class VoiceCaptureError extends Error {
  constructor(
    message: string,
    readonly code: VoiceCaptureErrorCode,
  ) {
    super(message);
    this.name = "VoiceCaptureError";
  }
}

export interface RecordedAudio {
  base64: string;
  mimeType: string;
}

export interface Recording {
  stop(): Promise<RecordedAudio>;
  cancel(): void;
}

export function isCaptureSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices?.getUserMedia === "function" &&
    typeof MediaRecorder !== "undefined"
  );
}

// One microphone stream for the whole page, reference-counted.
//
// Barge-in (use-barge-in) and the push-to-talk recorder both need the mic. Two
// independent getUserMedia calls compete for the device: on Windows headless
// Chromium the second MediaRecorder can end up inactive before it is stopped,
// which strands the UI in "listening". Sharing one stream is also what a real
// product does — the OS microphone is a single resource.
let sharedMic: MediaStream | null = null;
let sharedMicRequest: Promise<MediaStream> | null = null;
let micRefs = 0;

export async function acquireMicStream(): Promise<MediaStream> {
  if (!isCaptureSupported()) {
    throw new VoiceCaptureError("这个浏览器不能录音", "unsupported");
  }
  // A device that has gone away (unplugged, fake file ended) must not be
  // handed out again.
  if (sharedMic && !sharedMic.getAudioTracks().some((track) => track.readyState === "live")) {
    sharedMic = null;
    micRefs = 0;
  }
  if (!sharedMic) {
    // One in-flight request, not one per caller: barge-in and the recorder can
    // ask at the same instant, and two getUserMedia calls would race for the
    // device. The second caller awaits the same promise.
    sharedMicRequest ??= navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((stream) => {
        sharedMic = stream;
        return stream;
      })
      .catch(() => {
        throw new VoiceCaptureError("需要麦克风权限", "denied");
      })
      .finally(() => {
        sharedMicRequest = null;
      });
    await sharedMicRequest;
  }
  micRefs += 1;
  if (!sharedMic) throw new VoiceCaptureError("需要麦克风权限", "denied");
  return sharedMic;
}

export function releaseMicStream(): void {
  if (micRefs > 0) micRefs -= 1;
  if (micRefs > 0 || !sharedMic) return;
  for (const track of sharedMic.getTracks()) track.stop();
  sharedMic = null;
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

/** The one way a clip becomes a request body, for every recorder on the page. */
export async function encodeForUpload(blob: Blob): Promise<RecordedAudio> {
  const clip = await toWav16k(blob);
  return { base64: await blobToBase64(clip), mimeType: clip.type || "audio/webm" };
}

/**
 * Start one recording. The caller decides when to stop; the returned handle
 * owns the microphone track and releases it in both stop and cancel.
 */
export async function startRecording(): Promise<Recording> {
  if (!isCaptureSupported()) {
    throw new VoiceCaptureError("这个浏览器不能录音", "unsupported");
  }

  const stream = await acquireMicStream();

  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(stream);
  const mimeType = recorder.mimeType || "audio/webm";

  recorder.addEventListener("dataavailable", (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  });

  const releaseTracks = (): void => releaseMicStream();

  recorder.start();

  return {
    async stop(): Promise<RecordedAudio> {
      // The recorder may have stopped on its own (the fake/real device can end
      // a track, and a MediaRecorder stops when its only track ends). Calling
      // stop() on an inactive recorder throws InvalidStateError, which used to
      // leave the UI stuck in "listening" forever. In that case the chunks it
      // already produced are still usable.
      if (recorder.state !== "inactive") {
        const stopped = new Promise<void>((resolve) => {
          recorder.addEventListener("stop", () => resolve(), { once: true });
        });
        recorder.stop();
        await stopped;
      }
      releaseTracks();

      if (chunks.length === 0) {
        throw new VoiceCaptureError("没有录到声音", "empty");
      }
      const blob = new Blob(chunks, { type: mimeType });
      return encodeForUpload(blob);
    },

    cancel(): void {
      if (recorder.state !== "inactive") recorder.stop();
      releaseTracks();
    },
  };
}
