import { expect, it } from "vitest";
import { bestPlace, shareSeen } from "./places";

it("measures a part by the screen or by itself, whichever is smaller", () => {
  expect(shareSeen({ top: 0, height: 2000 }, 1000)).toBe(1);
  expect(shareSeen({ top: 500, height: 1000 }, 1000)).toBe(0.5);
  expect(shareSeen({ top: 700, height: 200 }, 1000)).toBe(1);
  expect(shareSeen({ top: 1200, height: 200 }, 1000)).toBe(0);
});

it("goes to the part seen best and does not waver at a border", () => {
  const at = (scroll: number, current: number) =>
    bestPlace(
      [
        { top: -scroll, height: 1000 },
        { top: 1000 - scroll, height: 1000 },
      ],
      1000,
      current,
    );
  expect(at(0, -1)).toBe(0);
  expect(at(520, 0)).toBe(0);
  expect(at(520, 1)).toBe(1);
  expect(at(600, 0)).toBe(1);
});

it("lets the swarm go between parts that want none", () => {
  expect(bestPlace([{ top: -900, height: 1000 }], 1000, -1)).toBe(-1);
});
