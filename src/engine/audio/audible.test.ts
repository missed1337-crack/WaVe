import { describe, expect, it } from "vitest";
import { audibleSpan } from "./audible";

const RATE = 8000;
const song = (...parts: Array<[seconds: number, level: number]>) =>
  Float32Array.from(parts.flatMap(([seconds, level]) => Array.from({ length: seconds * RATE }, (_, i) => (i % 2 ? level : -level))));

describe("audibleSpan", () => {
  it("leaves out the silence before and after the song", () => {
    expect(audibleSpan([song([1, 0], [20, 0.5], [3, 0.001])], RATE)).toEqual({ startMs: 1000, endMs: 21_000 });
  });

  it("keeps a quiet part inside the song and a soft ending that is still heard", () => {
    expect(audibleSpan([song([10, 0.5], [4, 0], [10, 0.5], [2, 0.05])], RATE)).toEqual({ startMs: 0, endMs: 26_000 });
  });

  it("cuts no more than 20 s of silence, and nothing of a silent file", () => {
    expect(audibleSpan([song([60, 0.5], [40, 0])], RATE)?.endMs).toBe(80_000);
    expect(audibleSpan([song([5, 0])], RATE)).toBeNull();
  });
});
