import type { WaveMode } from "./types";

export interface Tuning {
  artists: string[];
  fresh?: number;
  style?: string;
  /** What to play in the listener's own words, in place of a style and artists. */
  own?: string;
}
/** How much of the wave is new; without a choice the core plays it half and half. */
export const FRESH_SHARES = [0.25, undefined, 0.75] as const;

/** A choice kept by an older version becomes the nearest of today's. */
const freshShare = (saved?: number) => (saved === undefined ? undefined : saved < 0.5 ? FRESH_SHARES[0] : saved > 0.5 ? FRESH_SHARES[2] : undefined);

const ANEW = "nuvo.wave.anew.1";

/** My Wave began to learn anew in 1.0.24: a style or artists chosen from the old taste go with it, once. */
function forgetOldChoice(): void {
  try {
    if (localStorage.getItem(ANEW)) return;
    const { fresh } = waveTuning();
    localStorage.setItem("nuvo.wave.tuning", JSON.stringify({ artists: [], fresh }));
    localStorage.setItem(ANEW, "1");
  } catch {
    /* storage is blocked, so nothing was chosen either */
  }
}

export function waveTuning(): Tuning {
  try {
    const value = JSON.parse(localStorage.getItem("nuvo.wave.tuning") ?? "null");
    if (
      Array.isArray(value?.artists) &&
      value.artists.length <= 24 &&
      value.artists.every((name: unknown) => typeof name === "string") &&
      (value.fresh === undefined || typeof value.fresh === "number") &&
      (!value.style || typeof value.style === "string") &&
      (!value.own || (typeof value.own === "string" && value.own.length <= 100))
    )
      return { ...value, fresh: freshShare(value.fresh) };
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

forgetOldChoice();
