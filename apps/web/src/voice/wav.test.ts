import { describe, expect, it } from "vitest";
import { encodeWav16k } from "./wav.ts";

describe("encodeWav16k", () => {
  it("writes a 16 kHz mono 16-bit header and the samples", () => {
    const bytes = encodeWav16k([new Float32Array([0, 1, -1, 0.5])]);
    const view = new DataView(bytes.buffer);
    const text = (at: number, n: number) => String.fromCharCode(...bytes.subarray(at, at + n));

    expect([text(0, 4), text(8, 8), text(36, 4)]).toEqual(["RIFF", "WAVEfmt ", "data"]);
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(16_000);
    expect(view.getUint32(28, true)).toBe(32_000);
    expect(view.getUint16(32, true)).toBe(2);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(4, true)).toBe(44);
    expect(view.getUint32(40, true)).toBe(8);
    expect([0, 1, 2, 3].map((i) => view.getInt16(44 + i * 2, true))).toEqual([
      0, 32767, -32768, 16384,
    ]);
  });

  it("averages channels and clips out-of-range samples", () => {
    const bytes = encodeWav16k([new Float32Array([1, 3]), new Float32Array([0, 3])]);
    const view = new DataView(bytes.buffer);
    expect(view.getInt16(44, true)).toBe(16384);
    expect(view.getInt16(46, true)).toBe(32767);
  });
});
