import { describe, expect, it } from "vitest";
import { cutShort, type Screenful } from "./homeScreen";

const phone: Screenful = { standalone: true, search: "", screen: { width: 390, height: 844 }, inner: { width: 390, height: 797 } };

describe("a page on an iPhone's Home Screen", () => {
  it("is cut short by the height of the status bar", () => {
    expect(cutShort(phone)).toBe(true);
    expect(cutShort({ ...phone, inner: { width: 390, height: 844 } })).toBe(false);
  });
  it("is whole in a tab, with a bar of its own, on its side and over the keyboard", () => {
    expect(cutShort({ ...phone, standalone: false })).toBe(false);
    expect(cutShort({ ...phone, search: "?bar" })).toBe(false);
    expect(cutShort({ ...phone, inner: { width: 797, height: 390 } })).toBe(false);
    expect(cutShort({ ...phone, inner: { width: 390, height: 460 } })).toBe(false);
  });
});
