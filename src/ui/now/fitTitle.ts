import { useLayoutEffect, type RefObject } from "react";

/** Longer names are cut by letters, never through the middle of a line. */
export const LONGEST = 130;
const LINES = 3;
const LEAST_PX = 22;
const STEP = 0.94;

export function shortTitle(title: string): string {
  const letters = [...title];
  return letters.length > LONGEST
    ? `${letters
        .slice(0, LONGEST - 1)
        .join("")
        .trimEnd()}…`
    : title;
}

/** The size at which the name takes no more than three lines; `measure` tells how many it takes at a size. */
export function fittedSize(start: number, measure: (size: number) => number): number {
  let size = start;
  while (size > LEAST_PX && measure(size) > LINES) size = Math.max(LEAST_PX, size * STEP);
  return size;
}

/** Makes the letters of a long name smaller until the whole name stands on the page. */
export function useFittedTitle(title: RefObject<HTMLElement | null>, key: string): void {
  useLayoutEffect(() => {
    const element = title.current;
    const room = element?.parentElement;
    if (!element || !room) return;
    const fit = () => {
      element.style.fontSize = "";
      const start = Number.parseFloat(getComputedStyle(element).fontSize);
      if (!start) return;
      const size = fittedSize(start, (next) => {
        element.style.fontSize = `${next}px`;
        const style = getComputedStyle(element);
        const height = element.clientHeight - Number.parseFloat(style.paddingTop) - Number.parseFloat(style.paddingBottom);
        return Math.round(height / Number.parseFloat(style.lineHeight));
      });
      element.style.fontSize = size === start ? "" : `${size}px`;
    };
    fit();
    let width = room.clientWidth;
    const observer = new ResizeObserver(() => {
      if (room.clientWidth === width) return;
      width = room.clientWidth;
      fit();
    });
    observer.observe(room);
    return () => observer.disconnect();
  }, [title, key]);
}
