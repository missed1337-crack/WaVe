import { afterEach, describe, expect, it } from "vitest";
import { setPageTone, toneOf } from "./pageTone";

describe("the tone of the page", () => {
  afterEach(() => setPageTone(null));

  it("leans to the colourful parts of a picture and passes over clear pixels", () => {
    expect(toneOf([80, 80, 80, 255, 80, 80, 80, 255])).toEqual([80, 80, 80]);
    const [red, green, blue] = toneOf([90, 90, 90, 255, 90, 90, 90, 255, 30, 90, 30, 255, 255, 0, 0, 0])!;
    expect(green).toBe(90);
    expect(red).toBeLessThan(60);
    expect(blue).toBe(red);
    expect(toneOf([1, 2, 3, 0])).toBeNull();
  });

  it("is on the root only while there is a picture", () => {
    const root = document.documentElement;
    setPageTone([10, 20, 30]);
    expect(root.style.getPropertyValue("--page-tone")).toBe("rgb(10 20 30)");
    expect(root.hasAttribute("data-tone")).toBe(true);
    setPageTone(null);
    expect(root.style.getPropertyValue("--page-tone")).toBe("");
    expect(root.hasAttribute("data-tone")).toBe(false);
  });
});
