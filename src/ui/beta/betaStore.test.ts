// @vitest-environment jsdom
import { expect, it, vi } from "vitest";

it("keeps the choice and reads anything unknown as the usual look", async () => {
  localStorage.setItem("wave.beta", JSON.stringify({ glass: "blur", picture: "castle", glow: 5 }));
  vi.resetModules();
  const { useBetaLook, chooseBeta } = await import("./betaStore");
  expect(useBetaLook.getState()).toEqual({ picture: "columns", glow: "moon", sparks: "usual", dust: "usual" });
  chooseBeta({ sparks: "off", dust: "few" });
  vi.resetModules();
  expect((await import("./betaStore")).useBetaLook.getState()).toMatchObject({ picture: "columns", sparks: "off", dust: "few" });
});

it("goes back to the usual look on a reset", async () => {
  localStorage.removeItem("wave.beta");
  vi.resetModules();
  const { useBetaLook, chooseBeta, resetBeta } = await import("./betaStore");
  chooseBeta({ glow: "blood", sparks: "few", dust: "off" });
  resetBeta();
  expect(useBetaLook.getState()).toMatchObject({ glow: "moon", sparks: "usual", dust: "usual" });
});
