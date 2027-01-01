import { useEffect, useRef, useState, type RefObject } from "react";

export type DayPart = "morning" | "day" | "evening" | "night";

export const DAY_PARTS: DayPart[] = ["morning", "day", "evening", "night"];
/** How many phrases the locales keep for each part of the day, and for any hour. */
export const PART_PHRASES = 7;
export const ANY_PHRASES = 16;

/** Left alone for this long, the words turn by themselves. */
export const REST_MS = 3000;
const SCROLL_STEP = 90;
const SWIPE_PX = 36;

export function dayPart(hour: number): DayPart {
  if (hour < 5 || hour > 22) return "night";
  return hour < 12 ? "morning" : hour < 18 ? "day" : "evening";
}

/** The words of this hour first, then those of any hour between them, in a new order every time. */
export function phraseKeys(part: DayPart, random: () => number = Math.random): string[] {
  const own = Array.from({ length: PART_PHRASES - 1 }, (_, index) => `${part}.${index + 1}`);
  const any = Array.from({ length: ANY_PHRASES }, (_, index) => `any.${index}`);
  const rest = [...own, ...any];
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return [`${part}.0`, ...rest];
}

export interface Turn {
  at: number;
  /** The phrase that has just left, for its way out; null before the first turn. */
  from: number | null;
  back: boolean;
}

export function turned(turn: Turn, by: 1 | -1, count: number): Turn {
  return { at: (turn.at + by + count) % count, from: turn.at, back: by < 0 };
}

function scrollBox(node: HTMLElement): HTMLElement | Window {
  let parent = node.parentElement;
  while (parent && !/(auto|scroll)/.test(getComputedStyle(parent).overflowY)) parent = parent.parentElement;
  return parent ?? window;
}

/** Scrolling the page or swiping the words turns them; after three seconds of rest they go on alone. */
export function usePhraseTurns(target: RefObject<HTMLElement | null>, count: number): Turn {
  const [turn, setTurn] = useState<Turn>({ at: 0, from: null, back: false });
  const seen = useRef(true);

  useEffect(() => {
    const root = target.current;
    if (!root) return;
    const box = scrollBox(root);
    const top = () => (box instanceof Window ? box.scrollY : box.scrollTop);
    let timer: ReturnType<typeof setInterval>;
    const rest = () => {
      clearInterval(timer);
      timer = setInterval(() => {
        if (seen.current && !document.hidden) go(1);
      }, REST_MS);
    };
    const go = (by: 1 | -1) => setTurn((current) => turned(current, by, count));

    let from = top();
    const onScroll = () => {
      const way = top() - from;
      rest();
      if (Math.abs(way) < SCROLL_STEP) return;
      from = top();
      if (seen.current) go(way > 0 ? 1 : -1);
    };
    let touch: { x: number; y: number } | null = null;
    const onTouchStart = (event: TouchEvent) => {
      touch = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
    };
    const onTouchEnd = (event: TouchEvent) => {
      const end = event.changedTouches[0];
      if (!touch || !end) return;
      const dx = end.clientX - touch.x;
      const aside = Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(end.clientY - touch.y) * 1.5;
      touch = null;
      if (!aside) return;
      rest();
      go(dx < 0 ? 1 : -1);
    };

    const watcher = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([entry]) => (seen.current = entry.isIntersecting));
    watcher?.observe(root);
    rest();
    box.addEventListener("scroll", onScroll, { passive: true });
    root.addEventListener("touchstart", onTouchStart, { passive: true });
    root.addEventListener("touchend", onTouchEnd, { passive: true });
    return () => {
      clearInterval(timer);
      watcher?.disconnect();
      box.removeEventListener("scroll", onScroll);
      root.removeEventListener("touchstart", onTouchStart);
      root.removeEventListener("touchend", onTouchEnd);
    };
  }, [target, count]);

  return turn;
}
