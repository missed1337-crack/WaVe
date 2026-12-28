import { describe, expect, it } from "vitest";
import { followBands } from "./dotShader";

describe("followBands", () => {
  it("rises fast towards the loudest band it covers and falls slower", () => {
    const shown = new Float32Array(2);
    followBands(shown, [0, 1, 0, 0], 0.05);
    expect(shown[0]).toBeGreaterThan(0.6);
    expect(shown[1]).toBe(0);
    const peak = shown[0];
    followBands(shown, null, 0.05);
    expect(shown[0]).toBeLessThan(peak);
    expect(shown[0]).toBeGreaterThan(peak * 0.7);
  });

  it("settles to rest when the music stops", () => {
    const shown = new Float32Array([1, 0.5]);
    for (let i = 0; i < 100; i += 1) followBands(shown, null, 0.03);
    expect(Math.max(...shown)).toBeLessThan(0.004);
  });
});
