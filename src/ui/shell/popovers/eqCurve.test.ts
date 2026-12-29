import { describe, expect, it } from "vitest";
import { bandX, throughBands } from "./eqCurve";

describe("the equaliser's line", () => {
  const gains = [6, 5, 4, 2, 0, -2, -4, -5, -6, -7];

  it("passes through every set value", () => {
    const points = throughBands(gains);
    gains.forEach((db, index) => expect(points.find((point) => Math.abs(point.x - bandX(index, gains.length)) < 1e-9)?.db).toBeCloseTo(db));
    expect([points[0], points.at(-1)]).toEqual([{ x: 0, db: 6 }, { x: 1, db: -7 }]);
  });

  it("falls where the values fall and never overshoots", () => {
    const line = throughBands(gains).map(({ db }) => db);
    line.slice(1).forEach((db, index) => expect(db).toBeLessThanOrEqual(line[index] + 1e-9));
    const jump = throughBands([0, 0, 12, 0, 0]).map(({ db }) => db);
    expect(Math.min(...jump)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...jump)).toBe(12);
  });
});
