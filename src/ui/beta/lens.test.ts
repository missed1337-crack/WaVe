import { expect, it } from "vitest";
import { rim } from "./lens";

it("knows the way to the nearest edge of a rounded pane", () => {
  expect(rim(50, 2, 100, 40, 10)).toEqual({ depth: 2, nx: 0, ny: -1 });
  expect(rim(97, 20, 100, 40, 10)).toEqual({ depth: 3, nx: 1, ny: 0 });
  const corner = rim(0, 0, 100, 40, 10);
  expect(corner.depth).toBeLessThan(0);
  expect(corner.nx).toBeCloseTo(-Math.SQRT1_2);
});
