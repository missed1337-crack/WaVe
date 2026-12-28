import { create } from "zustand";

const key = "wave.interface";
function initialMode() {
  try { return localStorage.getItem(key) === "amoled"; }
  catch { return false; }
}

export const useAmoled = create<boolean>(() => initialMode());

function apply(enabled: boolean) {
  if (typeof document !== "undefined") document.documentElement.dataset.interface = enabled ? "amoled" : "classic";
}
apply(useAmoled.getState());
useAmoled.subscribe(apply);

export function selectInterface(value: string) {
  useAmoled.setState(value === "amoled");
  try { localStorage.setItem(key, value); } catch { /* Session only */ }
}
