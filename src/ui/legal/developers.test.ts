import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { COMPLAINTS } from "../free/freeState";
import { DEVELOPERS_EN, DEVELOPERS_RU, developersFile } from "./developers";

it("says the same number of things in both languages", () => {
  expect(DEVELOPERS_EN.parts.map(({ points }) => points.length)).toEqual(DEVELOPERS_RU.parts.map(({ points }) => points.length));
});

it("leaves the licence above itself and gives the address", () => {
  for (const { intro, parts } of [DEVELOPERS_RU, DEVELOPERS_EN]) {
    expect(intro.join(" ")).toContain("GNU AGPL v3");
    expect(parts.flatMap(({ points }) => points).join(" ")).toContain(COMPLAINTS);
  }
});

it("is the text of CONTRIBUTING.md", () => {
  expect(readFileSync("CONTRIBUTING.md", "utf8").replaceAll("\r\n", "\n")).toBe(developersFile());
});
