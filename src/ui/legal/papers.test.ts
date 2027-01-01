import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { COMPLAINTS } from "../free/freeState";
import { PAPER_FILES, PAPERS, paperFile, paperIn, type Paper } from "./papers";

const all = (paper: Paper, locale: string) => {
  const { intro, parts } = paperIn(paper, locale);
  return [...intro, ...parts.flatMap(({ points }) => points)].join(" ");
};

it.each(PAPERS)("%s says the same number of things in both languages and gives the address", (paper) => {
  const [ru, en] = ["ru", "en"].map((locale) => paperIn(paper, locale).parts.map(({ points }) => points.length));
  expect(en).toEqual(ru);
  for (const locale of ["ru", "en"]) expect(all(paper, locale)).toContain(COMPLAINTS);
});

it("leaves the licence above the terms for developers", () => {
  for (const locale of ["ru", "en"]) expect(all("developers", locale)).toContain("GNU AGPL v3");
});

it("does not say that the player on the site works on the listener's device", () => {
  expect(all("legal", "ru")).toContain("Плеер на сайте устроен иначе");
  expect(all("privacy", "ru")).toContain("плеер на сайте работает на сервере WaVe");
});

it.each(Object.entries(PAPER_FILES))("is the text of %s", (file, paper) => {
  expect(readFileSync(file, "utf8").replaceAll("\r\n", "\n")).toBe(paperFile(paper));
});
