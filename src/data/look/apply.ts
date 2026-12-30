import { presetLook } from "./accent";
import type { Preset, PresetMode, Tokens } from "./presets";

const ink = (percent: number) => `color-mix(in srgb, var(--n-ink) ${percent}%, transparent)`;

// Written inline so they win over the static defaults in the base stylesheet
const OLDER_NAMES: Record<string, string> = {
  "bg-canvas": "var(--n-deep)",
  "bg-panel": "var(--n-deep)",
  "bg-surface": "var(--n-raised)",
  "bg-elevated": "var(--n-raised)",
  "bg-primary": "var(--n-field)",
  "bg-overlay": "color-mix(in srgb, var(--n-field) 96%, transparent)",
  "bg-glass": "color-mix(in srgb, var(--n-field) 55%, transparent)",
  "bg-toolbox": ink(4),
  "bg-toolbox-active": ink(8),
  "border-primary": "var(--n-hair)",
  "border-secondary": ink(20),
  "border-tertiary": "var(--n-ink-3)",
  "border-toolbox-divider": "var(--n-hair)",
  "border-white-alpha-14": "var(--n-hair)",
  "border-white-alpha-33": ink(25),
  "text-primary": "var(--n-ink)",
  "text-secondary": "var(--n-ink-2)",
  "text-tertiary": "var(--n-ink-3)",
  "accent-primary": "var(--n-accent)",
  "accent-secondary": "var(--n-accent)",
  "accent-tertiary": "var(--n-accent)",
  "btn-primary-bg": "var(--n-control, var(--n-ink))",
  "btn-primary-text": "var(--n-on-control, var(--n-field))",
};

/** AMOLED: every ground of a dark look goes black, its ink and accent stay. */
const BLACK: Tokens = { "n-field": "#000000", "n-deep": "#000000", "n-raised": "#0e0e10" };

export function applyTokens(root: HTMLElement, key: string, look: Tokens, black = false): void {
  const tokens = black ? { ...look, ...BLACK } : look;
  root.toggleAttribute("data-black", black);
  const stale: string[] = [];
  for (let i = 0; i < root.style.length; i += 1) {
    const name = root.style.item(i);
    if (name.startsWith("--n-") && !(name.slice(2) in tokens)) stale.push(name);
  }
  for (const name of stale) root.style.removeProperty(name);
  for (const [name, value] of Object.entries(tokens)) root.style.setProperty(`--${name}`, value);
  for (const [name, value] of Object.entries(OLDER_NAMES)) root.style.setProperty(`--${name}`, value);
  root.dataset.look = key;
}

export function applyPresetTokens(root: HTMLElement, preset: Preset, mode: PresetMode, accent: string | null = null, light: string | null = null, black = false): void {
  applyTokens(root, `${preset.id}:${mode}`, presetLook(preset, mode, accent, light), black && mode === "dark");
}
