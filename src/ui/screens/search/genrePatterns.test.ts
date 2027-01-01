import { expect, it } from "vitest";
import en from "../../../i18n/locales/en.json";
import ru from "../../../i18n/locales/ru.json";
import { GENRE_LIST } from "./genrePatterns";

it("gives every genre a name in both languages and a picture that is neither empty nor full", () => {
  for (const { id, light, start } of GENRE_LIST) {
    for (const texts of [ru, en]) expect((texts.ui.search.genre as Record<string, string>)[id], id).toBeTruthy();
    let sum = 0;
    let count = 0;
    for (let y = 0.02; y < 1; y += 0.05)
      for (let x = 0.02; x < 1.8; x += 0.05) {
        const value = light(x, y, start, 1.8);
        expect(Number.isFinite(value), id).toBe(true);
        sum += Math.min(1, Math.max(0, value));
        count += 1;
      }
    expect(sum / count, id).toBeGreaterThan(0.05);
    expect(sum / count, id).toBeLessThan(0.7);
  }
});
