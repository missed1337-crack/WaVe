// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
});

it("keeps the chosen design after a reload and lets the user return to WaVe", async () => {
  (await import("./interfaceMode")).selectInterface("pure");
  expect(document.documentElement.dataset.interface).toBe("pure");
  vi.resetModules();
  const mode = await import("./interfaceMode");
  expect(mode.usePure.getState()).toBe(true);
  mode.selectInterface("classic");
  expect(document.documentElement.dataset.interface).toBe("classic");
});

it("moves the old black design to the new one and leaves it dark", async () => {
  localStorage.setItem("wave.interface", "amoled");
  localStorage.setItem("theme", "light");
  const mode = await import("./interfaceMode");
  expect(mode.usePure.getState()).toBe(true);
  expect(localStorage.getItem("wave.interface")).toBe("pure");
  expect(localStorage.getItem("theme")).toBe("dark");
});
