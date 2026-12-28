import { describe, expect, it } from "vitest";
import { bassOf, createPulse } from "./pulse";

const FRAME = 1 / 60;
const spectrum = (low: number, rest = 0.3) => Float32Array.from({ length: 48 }, (_, band) => (band < 13 ? low : rest));

function run(pulse: ReturnType<typeof createPulse>, seconds: number, low: (at: number) => number) {
  const beats: number[] = [];
  const kicks: number[] = [];
  for (let at = 0; at < seconds; at += FRAME) {
    pulse.hear(spectrum(low(at)));
    pulse.step(FRAME);
    beats.push(pulse.now.beat);
    kicks.push(pulse.now.kick);
  }
  const late = Math.floor(beats.length / 2);
  return { beats: beats.slice(late), kicks: kicks.slice(late) };
}

describe("the pulse of the wave", () => {
  it("swings widely on a loud song whose bass only moves a little", () => {
    const { beats, kicks } = run(createPulse(), 6, (at) => (at % 0.5 < 0.12 ? 0.92 : 0.74));
    expect(Math.max(...beats) - Math.min(...beats)).toBeGreaterThan(0.45);
    expect(Math.max(...kicks)).toBeGreaterThan(0.6);
    expect(Math.min(...kicks)).toBeLessThan(0.25);
  });

  it("feels a drum in the sound itself, and no drum in a high whistle", () => {
    const tone = (hz: number, loud: number) => Float32Array.from({ length: 2048 }, (_, at) => loud * Math.sin((2 * Math.PI * hz * at) / 48_000));
    expect(bassOf(tone(60, 0.8), 48_000)).toBeGreaterThan(0.5);
    expect(bassOf(tone(4000, 0.8), 48_000)).toBeLessThan(0.02);
    const pulse = createPulse();
    for (let i = 0; i < 60; i += 1) {
      pulse.hear(spectrum(0.5), tone(60, 0.1));
      pulse.step(FRAME);
    }
    expect(pulse.now.kick).toBeLessThan(0.2);
    pulse.hear(spectrum(0.5), tone(60, 0.8));
    pulse.step(FRAME);
    expect(pulse.now.kick).toBeGreaterThan(0.7);
    expect(pulse.now.beat).toBeGreaterThan(0.8);
  });

  it("falls to nothing in silence and stays within bounds", () => {
    const pulse = createPulse();
    run(pulse, 2, (at) => (at % 0.4 < 0.1 ? 1 : 0));
    for (const value of Object.values(pulse.now)) expect(value >= 0 && value <= 1).toBe(true);
    for (let i = 0; i < 180; i += 1) {
      pulse.hear(new Float32Array(48));
      pulse.step(FRAME);
    }
    for (const value of Object.values(pulse.now)) expect(value).toBeLessThan(0.02);
  });
});
