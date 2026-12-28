import recorded from "./presetTokens.json";

export type PresetId = "matrix" | "nuvo" | "ink" | "frost" | "moss" | "matcha" | "amber" | "dusk" | "blossom" | "velvet";
export type PresetMode = "light" | "dark";
export type Tokens = Record<string, string>;

export interface Preset {
  id: PresetId;
  modes: PresetMode[];
  tokens: Partial<Record<PresetMode, Tokens>>;
}

export const PRESET_IDS: PresetId[] = ["matrix", "nuvo", "ink", "frost", "moss", "matcha", "amber", "dusk", "blossom", "velvet"];

const table = recorded as Record<PresetId, { modes: PresetMode[]; tokens: Partial<Record<PresetMode, Tokens>> }>;

export const PRESETS: Preset[] = PRESET_IDS.map((id) => ({ id, modes: table[id].modes, tokens: table[id].tokens }));

export function getPreset(id: string): Preset {
  return PRESETS.find((preset) => preset.id === id) ?? PRESETS.find((preset) => preset.id === "nuvo")!;
}

export function resolvePresetMode(preset: Preset, wanted: PresetMode): PresetMode {
  return preset.modes.includes(wanted) ? wanted : preset.modes[0];
}
