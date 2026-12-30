import { describe, expect, it } from "vitest";
import { contrastRatio, parseColor } from "@/data/color/contrast";
import { lightTokens, presetLook } from "./accent";
import { getPreset } from "./presets";

const LIGHTS = ["#c9cdd8", "#1d7dff", "#ff1f3d", "#7dff2a", "#ffb02e", "#9a4dff"];

describe("the light behind the pages", () => {
  it("colours the controls of the usual theme and leaves a chosen accent or theme alone", () => {
    const matrix = getPreset("matrix");
    const { r, g, b } = parseColor(presetLook(matrix, "dark", null, "#1d7dff")["n-control"]);
    expect(b).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(r);
    expect(presetLook(matrix, "dark", "#ff463b", "#1d7dff")["n-control"]).toBe("#ff463b");
    expect(presetLook(getPreset("ink"), "dark", null, "#1d7dff")).toEqual(presetLook(getPreset("ink"), "dark", null));
  });

  it("keeps words and controls readable in both modes", () => {
    for (const light of LIGHTS)
      for (const mode of ["dark", "light"] as const) {
        const tokens = lightTokens(light, mode);
        expect(contrastRatio(tokens["n-ink"], tokens["n-field"])).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(tokens["n-control"], tokens["n-field"])).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(tokens["n-on-control"], tokens["n-control"])).toBeGreaterThanOrEqual(4.5);
      }
  });
});
