// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
});

it("keeps the chosen design after a reload and lets the user return to WaVe", async () => {
  (await import("./interfaceMode")).selectInterface("beta");
  expect(document.documentElement.dataset.interface).toBe("beta");
  vi.resetModules();
  const mode = await import("./interfaceMode");
  expect(mode.useBeta.getState()).toBe(true);
  mode.selectInterface("classic");
  expect(document.documentElement.dataset.interface).toBe("classic");
});

it.each([
  ["amoled", "dark"],
  ["pure", "light"],
])("brings whoever had the design %s back to WaVe", async (gone, theme) => {
  localStorage.setItem("wave.interface", gone);
  localStorage.setItem("theme", "light");
  await import("./interfaceMode");
  expect(document.documentElement.dataset.interface).toBe("classic");
  expect(localStorage.getItem("wave.interface")).toBe("classic");
  expect(localStorage.getItem("theme")).toBe(theme);
});
