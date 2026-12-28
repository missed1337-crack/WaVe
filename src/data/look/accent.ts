import { contrastRatio, parseColor } from "@/data/color/contrast";
import { fixContrast } from "./appearance/deriveTheme";
import type { Preset, PresetId, PresetMode, Tokens } from "./presets";

/** Ready accents; any other colour comes from the picker or a HEX code. */
export const ACCENTS = [
  { id: "lemon", colour: "#f5f56c" },
  { id: "lime", colour: "#92f24a" },
  { id: "sage", colour: "#dcecc9" },
  { id: "blue", colour: "#4a8bff" },
  { id: "orchid", colour: "#f2c6fa" },
  { id: "mint", colour: "#c6fbe2" },
  { id: "coral", colour: "#ff463b" },
  { id: "violet", colour: "#8a79ff" },
  { id: "white", colour: "#ffffff" },
] as const;

export const HALFTONE: PresetId = "matrix";

export function isAccent(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/.test(value);
}

export function onAccent(accent: string): string {
  return contrastRatio("#0b0c0a", accent) >= contrastRatio("#ffffff", accent) ? "#0b0c0a" : "#ffffff";
}

/** Carries the accent into the controls: buttons, switches, sliders and the progress of the song. */
export function accentTokens(accent: string, field: string): Tokens {
  const colour = fixContrast(accent, field, 3);
  const { r, g, b } = parseColor(colour);
  return {
    "n-accent": colour,
    "n-ring": colour,
    "n-control": colour,
    "n-on-control": onAccent(colour),
    "n-progress": `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, 0.24)`,
  };
}

export function withAccent(tokens: Tokens, accent: string | null, filled: boolean): Tokens {
  if (accent === null && !filled) return tokens;
  return { ...tokens, ...accentTokens(accent ?? tokens["n-accent"], tokens["n-field"]) };
}

export function presetLook(preset: Preset, mode: PresetMode, accent: string | null): Tokens {
  const tokens = preset.tokens[mode] ?? preset.tokens[preset.modes[0]] ?? {};
  return withAccent(tokens, accent, preset.id === HALFTONE);
}
