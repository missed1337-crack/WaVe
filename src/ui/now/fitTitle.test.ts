import { describe, expect, it } from "vitest";
import { fittedSize, LONGEST, shortTitle } from "./fitTitle";

describe("the name of the song", () => {
  it("keeps its size while it takes three lines or fewer", () => {
    expect(fittedSize(80, () => 3)).toBe(80);
  });

  it("gets smaller until it takes three lines", () => {
    const size = fittedSize(80, (next) => Math.ceil(next / 15));
    expect(size).toBeLessThanOrEqual(45);
    expect(size).toBeGreaterThan(40);
  });

  it("stops at the least size", () => {
    expect(fittedSize(80, () => 9)).toBe(22);
  });

  it("is cut by whole letters only when it is endless", () => {
    expect(shortTitle("I hate myself")).toBe("I hate myself");
    const cut = shortTitle("🌊".repeat(LONGEST + 5));
    expect([...cut]).toHaveLength(LONGEST);
    expect(cut.endsWith("🌊…")).toBe(true);
  });
});
