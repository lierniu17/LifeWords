// Microphone capture — one short recording, held in memory only.
//
// Raw audio never leaves this function's caller except as the request body of a
// single turn, and is never written anywhere (AC-29). The provider is not chosen
// yet, so the MIME type is whatever MediaRecorder negotiated; the Bridge adapter
// is expected to sniff it from `mime_type`.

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

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

/**
 * Start one recording. The caller decides when to stop; the returned handle
 * owns the microphone track and releases it in both stop and cancel.
 */
export async function startRecording(): Promise<Recording> {
  if (!isCaptureSupported()) {
    throw new VoiceCaptureError("这个浏览器不能录音", "unsupported");
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    throw new VoiceCaptureError("需要麦克风权限", "denied");
  }

  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(stream);
  const mimeType = recorder.mimeType || "audio/webm";

  recorder.addEventListener("dataavailable", (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  });

  const releaseTracks = (): void => {
    for (const track of stream.getTracks()) track.stop();
  };

  recorder.start();

  return {
    async stop(): Promise<RecordedAudio> {
      const stopped = new Promise<void>((resolve) => {
        recorder.addEventListener("stop", () => resolve(), { once: true });
      });
      recorder.stop();
      await stopped;
      releaseTracks();

      if (chunks.length === 0) {
        throw new VoiceCaptureError("没有录到声音", "empty");
      }
      const blob = new Blob(chunks, { type: mimeType });
      return { base64: await blobToBase64(blob), mimeType };
    },

    cancel(): void {
      if (recorder.state !== "inactive") recorder.stop();
      releaseTracks();
    },
  };
}
