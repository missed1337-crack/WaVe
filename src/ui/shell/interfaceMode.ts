import { create } from "zustand";

export const INTERFACES = ["classic", "beta"] as const;
export type Interface = (typeof INTERFACES)[number];

const key = "wave.interface";
/** Designs that are gone. The black one was always dark, so whoever had it stays on dark. */
const GONE = ["amoled", "pure"];

function initialMode(): Interface {
  try {
    const kept = localStorage.getItem(key);
    if (kept && GONE.includes(kept)) {
      if (kept === "amoled") localStorage.setItem("theme", "dark");
      localStorage.setItem(key, "classic");
      localStorage.removeItem("wave.pure.side");
      return "classic";
    }
    return INTERFACES.includes(kept as Interface) ? (kept as Interface) : "classic";
  } catch {
    return "classic";
  }
}

const first = initialMode();
export const useBeta = create<boolean>(() => first === "beta");

function apply(mode: Interface) {
  if (typeof document !== "undefined") document.documentElement.dataset.interface = mode;
}
apply(first);

export function selectInterface(value: string) {
  const mode = INTERFACES.includes(value as Interface) ? (value as Interface) : "classic";
  apply(mode);
  useBeta.setState(mode === "beta", true);
  try {
    localStorage.setItem(key, mode);
  } catch {
    /* Session only */
  }
}
