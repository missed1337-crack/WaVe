import { describe, expect, it } from "vitest";
import { stylesOf } from "./useWaveStyles";

describe("stylesOf", () => {
  it("shares add up to 100 even when artists have several styles", () => {
    const styles = stylesOf([
      { name: "A", weight: 60, genres: ["phonk", "house", "hip-hop"] },
      { name: "B", weight: 30, genres: ["phonk"] },
      { name: "C", weight: 10, genres: [] },
    ]);
    expect(styles.map((style) => [style.name, style.percent])).toEqual([
      ["phonk", 56],
      ["house", 22],
      ["hip-hop", 22],
    ]);
    expect(styles[0].artists).toEqual(["A", "B"]);
  });

  it("is empty while no style is known", () => {
    expect(stylesOf([{ name: "C", weight: 10, genres: [] }])).toEqual([]);
  });
});
