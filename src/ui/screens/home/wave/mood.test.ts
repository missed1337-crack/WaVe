import { describe, expect, it } from "vitest";
import { createMood, moodColour, moodHint } from "./mood";

const tone = (rms: number) => Float32Array.from({ length: 512 }, (_, at) => rms * Math.SQRT2 * Math.sin(at / 5));
const play = (mood: ReturnType<typeof createMood>, rms: number, gain = 1, seconds = 12) => {
  for (let at = 0; at < seconds; at += 1 / 30) {
    mood.hear(tone(rms * gain), gain);
    mood.step(1 / 30);
  }
  return mood.now;
};

describe("the mood of the music", () => {
  it("goes from a quiet piano to phonk, whatever the volume", () => {
    const [piano, rap, phonk] = [0.09, 0.25, 0.46].map((rms) => play(createMood(), rms));
    expect(piano).toBeLessThan(0.1);
    expect(rap).toBeGreaterThan(0.3);
    expect(rap).toBeLessThan(0.6);
    expect(phonk).toBeGreaterThan(0.9);
    expect(play(createMood(), 0.46, 0.2)).toBeCloseTo(phonk, 1);
  });

  it("listens to the title before the artist, and to the sound when neither says anything", () => {
    expect(moodHint("Агрессивный фонк", ["lo-fi"])?.force).toBe(1);
    expect(moodHint("Metallic", [])).toBeNull();
    expect(moodHint("Song", ["metal"])?.force).toBe(1);
    const mood = createMood();
    mood.hint(moodHint("Song", ["metal"]));
    expect(play(mood, 0.26)).toBeGreaterThan(0.65);
  });

  it("keeps the colour through silence and turns to the next song without a jump", () => {
    const mood = createMood();
    const loud = play(mood, 0.46);
    expect(play(mood, 0)).toBeCloseTo(loud, 2);
    mood.next();
    mood.hear(tone(0.08));
    mood.step(1 / 30);
    expect(mood.now).toBeGreaterThan(loud - 0.1);
    expect(play(mood, 0.08)).toBeLessThan(0.1);
  });

  it("is green or blue when calm, red when hard and dark at the edges of the hardest", () => {
    for (const light of [true, false]) {
      const calm = moodColour(0, light).heart;
      const cool = moodColour(0.26, light).heart;
      const hard = moodColour(1, light);
      expect(calm[1]).toBeGreaterThan(calm[0]);
      expect(cool[2]).toBeGreaterThan(cool[0]);
      expect(hard.heart[0]).toBeGreaterThan(5 * hard.heart[2]);
      expect(hard.edge[0]).toBeLessThan(hard.heart[0] / 2);
      expect(moodColour(0.3, light).edge).toEqual(moodColour(0.3, light).heart);
    }
  });
});
