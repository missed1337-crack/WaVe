// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { selectInterface } from "./interfaceMode";

it("restores AMOLED after reload and lets the user return to WaVe", async () => {
  selectInterface("amoled");
  expect(document.documentElement.dataset.interface).toBe("amoled");
  vi.resetModules();
  const mode = await import("./interfaceMode");
  expect(mode.useAmoled.getState()).toBe(true);
  mode.selectInterface("classic");
  expect(document.documentElement.dataset.interface).toBe("classic");
});
