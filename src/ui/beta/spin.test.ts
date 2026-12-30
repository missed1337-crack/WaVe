import { expect, it } from "vitest";
import { settled } from "./spin";

it("lets a thrown row fall back to its own pace and stop there", () => {
  expect(settled(20, 1, 0)).toBe(20);
  const later = settled(20, 1, 620);
  expect(later).toBeGreaterThan(1);
  expect(later).toBeLessThan(9);
  expect(settled(20, 1, 9000)).toBe(1);
  expect(settled(-20, -1, 9000)).toBe(-1);
});
