import { create } from "zustand";
import { setSystemColours } from "../ports/theme";

export const INTERFACES = ["classic", "beta", "pure"] as const;
export type Interface = (typeof INTERFACES)[number];

const key = "wave.interface";
/** The black design that "pure" took the place of. */
const OLD_BLACK = "amoled";

function initialMode(): Interface {
  try {
    const kept = localStorage.getItem(key);
    if (kept === OLD_BLACK) {
      // it was always dark, so whoever had chosen it stays on black
      localStorage.setItem(key, "pure");
      localStorage.setItem("theme", "dark");
      return "pure";
    }
    return INTERFACES.includes(kept as Interface) ? (kept as Interface) : "classic";
  } catch {
    return "classic";
  }
}

const first = initialMode();
export const usePure = create<boolean>(() => first === "pure");
export const useBeta = create<boolean>(() => first === "beta");

function apply(mode: Interface) {
  if (typeof document !== "undefined") document.documentElement.dataset.interface = mode;
  setSystemColours(mode === "pure");
}
apply(first);

export function selectInterface(value: string) {
  const mode = INTERFACES.includes(value as Interface) ? (value as Interface) : "classic";
  apply(mode);
  usePure.setState(mode === "pure", true);
  useBeta.setState(mode === "beta", true);
  try {
    localStorage.setItem(key, mode);
  } catch {
    /* Session only */
  }
}
