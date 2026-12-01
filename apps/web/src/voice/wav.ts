// Recorded clip -> 16 kHz mono WAV, the one format every speech service takes.
//
// MediaRecorder produces webm/opus on Chrome and mp4/aac on Safari, and the
// recogniser answers "success, heard nothing" for containers it cannot decode.
// Converting here keeps the Bridge free of a transcoder.

const SAMPLE_RATE = 16_000;
const HEADER_BYTES = 44;

export function encodeWav16k(channels: readonly Float32Array[]): Uint8Array<ArrayBuffer> {
  const length = channels[0]?.length ?? 0;
  const bytes = new Uint8Array(HEADER_BYTES + length * 2);
  const view = new DataView(bytes.buffer);
  const tag = (at: number, text: string): void => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(at + i, text.charCodeAt(i));
  };

  tag(0, "RIFF");
  view.setUint32(4, 36 + length * 2, true);
  tag(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, length * 2, true);

  for (let i = 0; i < length; i += 1) {
    let sum = 0;
    for (const channel of channels) sum += channel[i] ?? 0;
    const sample = Math.max(-1, Math.min(1, sum / channels.length));
    view.setInt16(HEADER_BYTES + i * 2, Math.round(sample * (sample < 0 ? 32768 : 32767)), true);
  }
  return bytes;
}

/**
 * Convert a clip for upload. When the browser cannot decode it the original is
 * sent unchanged: the Bridge then refuses it loudly and degrades (AC-25).
 */
export async function toWav16k(blob: Blob): Promise<Blob> {
  try {
    // decodeAudioData resamples to the context's rate.
    const context = new OfflineAudioContext(1, 1, SAMPLE_RATE);
    const decoded = await context.decodeAudioData(await blob.arrayBuffer());
    const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) =>
      decoded.getChannelData(i),
    );
    return new Blob([encodeWav16k(channels)], { type: "audio/wav" });
  } catch {
    return blob;
  }
}
