// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
});

it.each([
  ["classic", "light"],
  ["beta", "light"],
  ["pure", "light"],
  ["amoled", "dark"],
])("shows the one design to whoever had %s", async (had, theme) => {
  localStorage.setItem("wave.interface", had);
  localStorage.setItem("theme", "light");
  await import("./interfaceMode");
  expect(document.documentElement.dataset.interface).toBe("beta");
  expect(localStorage.getItem("wave.interface")).toBeNull();
  expect(localStorage.getItem("theme")).toBe(theme);
});
