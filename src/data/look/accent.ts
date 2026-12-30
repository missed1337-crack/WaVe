import { contrastRatio, parseColor, toHex } from "@/data/color/contrast";
import { create } from "zustand";
import { deriveRoles, fixContrast } from "./appearance/deriveTheme";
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

/** The light behind the pages colours the whole design, as long as the person has not chosen a theme or an accent of their own. */
/** The system design has colours of its own: themes do not reach it, only light, dark and the person's accent. */
export const useSystem = create<{ on: boolean }>(() => ({ on: false }));

export const useLight = create<{ colour: string | null }>(() => ({ colour: null }));

const towards = (from: string, to: string, share: number) => {
  const a = parseColor(from);
  const b = parseColor(to);
  return toHex({ r: a.r + (b.r - a.r) * share, g: a.g + (b.g - a.g) * share, b: a.b + (b.b - a.b) * share, a: 1 });
};

export function lightTokens(light: string, mode: PresetMode): Tokens {
  const dark = mode === "dark";
  const roles = deriveRoles(towards(dark ? "#0f1013" : "#f3f4f6", light, dark ? 0.045 : 0.05), dark ? towards(light, "#ffffff", 0.74) : light, mode);
  return {
    "n-field": roles.field,
    "n-deep": dark ? towards("#050506", light, 0.025) : roles.deep,
    "n-raised": roles.raised,
    "n-ink": roles.ink,
    "n-ink-2": roles.ink2,
    "n-ink-3": roles.ink3,
    "n-hair": roles.hair,
    "n-tint": roles.tint,
    ...accentTokens(roles.accent, roles.field),
  };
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

const SYSTEM: Record<PresetMode, Tokens & { "n-accent": string; "n-field": string }> = {
  light: {
    "n-field": "#ffffff",
    "n-deep": "#ffffff",
    "n-raised": "#f2f2f7",
    "n-ink": "#1d1d1f",
    "n-ink-2": "#5f5f64",
    "n-ink-3": "#6e6e73",
    "n-hair": "rgba(60, 60, 67, 0.16)",
    "n-tint": "rgba(118, 118, 128, 0.12)",
    "n-accent": "#0071e3",
  },
  dark: {
    "n-field": "#000000",
    "n-deep": "#000000",
    "n-raised": "#1c1c1e",
    "n-ink": "#f5f5f7",
    "n-ink-2": "#aeaeb2",
    "n-ink-3": "#98989d",
    "n-hair": "rgba(255, 255, 255, 0.13)",
    "n-tint": "rgba(118, 118, 128, 0.24)",
    "n-accent": "#0a84ff",
  },
};

export function systemTokens(mode: PresetMode, accent: string | null): Tokens {
  const base = SYSTEM[mode];
  const tokens = { ...base, ...accentTokens(accent ?? base["n-accent"], base["n-field"]) };
  // white words on a colour, as the system does it, wherever they can be read
  return contrastRatio("#ffffff", tokens["n-control"]) >= 3 ? { ...tokens, "n-on-control": "#ffffff" } : tokens;
}

export function presetLook(preset: Preset, mode: PresetMode, accent: string | null, light: string | null = null): Tokens {
  if (light && accent === null && preset.id === HALFTONE) return lightTokens(light, mode);
  const tokens = preset.tokens[mode] ?? preset.tokens[preset.modes[0]] ?? {};
  return withAccent(tokens, accent, preset.id === HALFTONE);
}
