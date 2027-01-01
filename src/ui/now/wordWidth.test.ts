import { describe, expect, it } from "vitest";
import { widestWord } from "./wordWidth";

describe("the widest word of a title", () => {
  it("is the one that decides the size", () => {
    expect(widestWord("a METAMORPHOSIS")).toBe(widestWord("METAMORPHOSIS"));
    expect(widestWord("METAMORPHOSIS")).toBeGreaterThan(widestWord("metamorphosis"));
  });

  it("is never nothing", () => {
    expect(widestWord("")).toBe(1);
  });
});
