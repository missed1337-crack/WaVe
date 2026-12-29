import { create } from "zustand";

export const INTERFACES = ["classic", "beta", "amoled"] as const;
export type Interface = (typeof INTERFACES)[number];

const key = "wave.interface";
function initialMode(): Interface {
  try {
    const kept = localStorage.getItem(key) as Interface;
    return INTERFACES.includes(kept) ? kept : "classic";
  } catch {
    return "classic";
  }
}

const first = initialMode();
export const useAmoled = create<boolean>(() => first === "amoled");
export const useBeta = create<boolean>(() => first === "beta");

function apply(mode: Interface) {
  if (typeof document !== "undefined") document.documentElement.dataset.interface = mode;
}
apply(first);

export function selectInterface(value: string) {
  const mode = INTERFACES.includes(value as Interface) ? (value as Interface) : "classic";
  apply(mode);
  useAmoled.setState(mode === "amoled", true);
  useBeta.setState(mode === "beta", true);
  try {
    localStorage.setItem(key, mode);
  } catch {
    /* Session only */
  }
}
