// @vitest-environment node
import { describe, expect, it } from "vitest";
import { isKept, onServicePage, startAddress } from "./pages";

describe("Yandex's pages", () => {
  it("a guest starts at the sign-in, a kept one at the music", () => {
    expect(startAddress("yandex", false)).toMatch(/^https:\/\/passport\.yandex\.ru\/auth\?/);
    expect(startAddress("yandex", true)).toBe("https://music.yandex.ru/");
    expect(startAddress("vk", true)).toBe(startAddress("vk", false));
  });

  it("the cookie of a guest is no sign-in", () => {
    expect(isKept({ value: "noauth:1798614317" })).toBe(false);
    expect(isKept({ value: "" })).toBe(false);
    expect(isKept({ value: "3:17986.5.0" })).toBe(true);
  });

  it("runs the script on the music pages, never where the password is typed", () => {
    expect(onServicePage("yandex", "https://music.yandex.ru/home")).toBe(true);
    expect(onServicePage("yandex", "https://passport.yandex.ru/auth")).toBe(false);
    expect(onServicePage("yandex", "https://music.yandex.ru.example.org/")).toBe(false);
  });
});
