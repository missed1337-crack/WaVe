// @vitest-environment jsdom
import { expect, it } from "vitest";
import { lastSpan } from "./BetaHome";

it.each([4, 2])("ends the grid of mixes with a straight edge in %i columns", (columns) => {
  for (let count = columns === 4 ? 3 : 3; count < 14; count += 1) {
    const cells = 4 + 2 + (count - 3) + lastSpan(count, columns);
    expect(cells % columns).toBe(0);
  }
});
