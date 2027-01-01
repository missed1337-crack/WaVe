// @vitest-environment jsdom
import { expect, it, vi } from "vitest";

it("keeps the choice and reads anything unknown as the usual look", async () => {
  localStorage.setItem("wave.beta", JSON.stringify({ glass: "blur", picture: "castle", glow: 5 }));
  vi.resetModules();
  const { useBetaLook, chooseBeta } = await import("./betaStore");
  expect(useBetaLook.getState()).toEqual({ glass: "blur", picture: "columns", glow: "moon", rim: true, sparks: "usual" });
  chooseBeta({ glass: "none", rim: false, sparks: "off" });
  expect(JSON.parse(localStorage.getItem("wave.beta")!)).toMatchObject({ glass: "none" });
  vi.resetModules();
  expect((await import("./betaStore")).useBetaLook.getState()).toMatchObject({ glass: "none", rim: false, sparks: "off" });
});

it("starts without glass and goes back to that on a reset", async () => {
  localStorage.removeItem("wave.beta");
  vi.resetModules();
  const { useBetaLook, chooseBeta, resetBeta } = await import("./betaStore");
  expect(useBetaLook.getState().glass).toBe("none");
  chooseBeta({ glass: "clear", glow: "blood", sparks: "few" });
  resetBeta();
  expect(useBetaLook.getState()).toMatchObject({ glass: "none", glow: "moon", sparks: "usual" });
});
