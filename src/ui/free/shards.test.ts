import { describe, expect, it } from "vitest";
import { cut, pace, type Shard } from "./shards";

const size = ({ corners: [a, b, c] }: Shard): number => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;

describe("the shards of a pane", () => {
  it("cover all of it", () => {
    for (let time = 0; time < 50; time++) {
      const shards = cut(340, 74);
      expect(shards.reduce((sum, shard) => sum + size(shard), 0)).toBeCloseTo(340 * 74, 3);
    }
  });

  it("are many and small", () => {
    const shards = cut(340, 74);
    expect(shards.length).toBeGreaterThan(150);
    expect(shards.length).toBeLessThan(400);
  });

  it("stay within it", () => {
    for (const { x, y, corners } of cut(200, 50)) {
      for (const [left, top] of corners) {
        expect(x + left).toBeGreaterThan(-0.001);
        expect(x + left).toBeLessThan(200.001);
        expect(y + top).toBeGreaterThan(-0.001);
        expect(y + top).toBeLessThan(50.001);
      }
    }
  });
});

it("holds the shards in the air before they fall", () => {
  expect(pace(0)).toBeGreaterThan(1);
  expect(pace(300)).toBeLessThan(0.3);
  expect(pace(1000)).toBeGreaterThan(1);
});
