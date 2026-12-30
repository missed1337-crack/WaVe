import { create } from "zustand";

const KEY = "wave.pure.side";

/** The pane with names and the narrow one with pictures only; its margin of 12px is on top of these. */
export const PURE_WIDE = 236;
export const PURE_NARROW = 68;
export const PURE_MARGIN = 12;

const read = (): boolean => {
  try {
    return localStorage.getItem(KEY) !== "narrow";
  } catch {
    return true;
  }
};

export const usePureSide = create<{ wide: boolean }>(() => ({ wide: read() }));

export function setPureWide(wide: boolean): void {
  usePureSide.setState({ wide });
  try {
    localStorage.setItem(KEY, wide ? "wide" : "narrow");
  } catch {
    /* Session only */
  }
}

export const pureSpace = (wide: boolean): number => PURE_MARGIN + (wide ? PURE_WIDE : PURE_NARROW);
