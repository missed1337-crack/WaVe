import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/data/color/contrast";
import { ACCENTS, presetLook } from "./accent";
import { PRESETS, getPreset } from "./presets";

describe("accent", () => {
  it("a style without a picked accent keeps its own controls; Dot-Matrix paints them itself", () => {
    expect(presetLook(getPreset("nuvo"), "dark", null)).toEqual(getPreset("nuvo").tokens.dark);
    const matrix = presetLook(getPreset("matrix"), "dark", null);
    expect(matrix["n-control"]).toBe("#dcecc9");
    expect(matrix["n-progress"]).toBe("rgba(220, 236, 201, 0.24)");
  });

  it("every ready accent stays visible on every style, and its label readable on it", () => {
    const failures: string[] = [];
    for (const preset of PRESETS)
      for (const mode of preset.modes)
        for (const { id, colour } of ACCENTS) {
          const tokens = presetLook(preset, mode, colour);
          if (contrastRatio(tokens["n-control"], tokens["n-field"]) < 3) failures.push(`${id} on ${preset.id} ${mode}`);
          if (contrastRatio(tokens["n-on-control"], tokens["n-control"]) < 4.5) failures.push(`label on ${id}, ${preset.id} ${mode}`);
        }
    expect(failures).toEqual([]);
  });

  it("on the dark styles the ready accents show exactly as picked", () => {
    for (const { colour } of ACCENTS) expect(presetLook(getPreset("matrix"), "dark", colour)["n-accent"]).toBe(colour);
  });
});
