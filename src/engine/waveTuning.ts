import type { WaveMode } from "./types";

export interface Tuning {
  artists: string[];
  fresh?: number;
  style?: string;
  /** What to play in the listener's own words, in place of a style and artists. */
  own?: string;
}
export function waveTuning(): Tuning {
  try {
    const value = JSON.parse(localStorage.getItem("nuvo.wave.tuning") ?? "null");
    if (
      Array.isArray(value?.artists) &&
      value.artists.length <= 24 &&
      value.artists.every((name: unknown) => typeof name === "string") &&
      [undefined, 0.1, 0.7].includes(value.fresh) &&
      (!value.style || typeof value.style === "string") &&
      (!value.own || (typeof value.own === "string" && value.own.length <= 100))
    )
      return value;
  } catch {
    /* use automatic selection */
  }
  return { artists: [] };
}

export function chosenWave(): WaveMode {
  try {
    return localStorage.getItem("nuvo.wave.mode") === "new" ? "new" : "mine";
  } catch {
    return "mine";
  }
}
