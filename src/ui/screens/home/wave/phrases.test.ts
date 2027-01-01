import { describe, expect, it } from "vitest";
import en from "@/i18n/locales/en.json";
import ru from "@/i18n/locales/ru.json";
import { ANY_PHRASES, DAY_PARTS, dayPart, PART_PHRASES, phraseKeys, turned } from "./phrases";

describe("the large words on Home", () => {
  it("open with the words of the hour and hold no phrase twice", () => {
    expect([3, 8, 14, 20, 23].map(dayPart)).toEqual(["night", "morning", "day", "evening", "night"]);
    const keys = phraseKeys("evening");
    expect(keys[0]).toBe("evening.0");
    expect(new Set(keys).size).toBe(PART_PHRASES + ANY_PHRASES);
    expect(keys.some((key) => key.startsWith("morning"))).toBe(false);
  });

  it("go round both ways", () => {
    const start = { at: 0, from: null, back: false };
    expect(turned(start, -1, 5)).toEqual({ at: 4, from: 0, back: true });
    expect(turned({ at: 4, from: 3, back: false }, 1, 5)).toEqual({ at: 0, from: 4, back: false });
  });

  it("are two short lines in every language", () => {
    for (const { hero } of [ru.ui.home, en.ui.home]) {
      for (const [part, count] of [...DAY_PARTS.map((name) => [name, PART_PHRASES] as const), ["any", ANY_PHRASES] as const]) {
        const phrases = Object.values(hero[part]);
        expect(phrases).toHaveLength(count);
        for (const phrase of phrases) {
          const lines = phrase.split("\n");
          expect(lines).toHaveLength(2);
          for (const line of lines) expect(line.length, phrase).toBeLessThanOrEqual(14);
        }
      }
    }
  });
});
