// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { allows, tierFor } from "./betaStore";

it("opens to a plan its own pictures and those of the plan below", () => {
  expect(allows(null, tierFor("columns"))).toBe(true);
  expect(allows(null, tierFor("hands"))).toBe(false);
  expect(allows("plus", tierFor("hands"))).toBe(true);
  expect(allows("plus", tierFor("statue"))).toBe(false);
  expect(allows("pro", tierFor("hands"))).toBe(true);
});

it("keeps the choice and reads anything unknown as the usual look", async () => {
  localStorage.setItem("wave.beta", JSON.stringify({ glass: "clear", picture: "castle", glow: 5 }));
  vi.resetModules();
  const { useBetaLook, chooseBeta } = await import("./betaStore");
  expect(useBetaLook.getState()).toEqual({ glass: "clear", picture: "columns", glow: "blue" });
  chooseBeta({ glass: "none" });
  expect(JSON.parse(localStorage.getItem("wave.beta")!)).toMatchObject({ glass: "none" });
  vi.resetModules();
  expect((await import("./betaStore")).useBetaLook.getState().glass).toBe("none");
});
