import { useLayoutEffect, useRef, type RefObject } from "react";

type Edge = { x: number; speed: number };

function advance(edge: Edge, goal: number, k: number, damping: number, dt: number) {
  edge.speed += ((goal - edge.x) * k - 2 * damping * Math.sqrt(k) * edge.speed) * dt;
  edge.x += edge.speed * dt;
  return Math.abs(goal - edge.x) + Math.abs(edge.speed) / 15;
}

/** The bar the drop runs in, and its stops: the links of the bar, or what is marked as a stop. */
export const trackOf = (root: HTMLElement | null): HTMLElement | null => root?.querySelector<HTMLElement>("[data-drop-track]") ?? root?.querySelector("nav") ?? null;
export const stopsOf = (track: HTMLElement): HTMLElement[] => {
  const marked = track.querySelectorAll<HTMLElement>("[data-stop]");
  return Array.from(marked.length ? marked : track.querySelectorAll("a"));
};

// Coordinates are in tab widths, so a resize needs no new measurements.
export function useTabSpring(ref: RefObject<HTMLDivElement | null>, selected: number) {
  const move = useRef<(index: number, held: boolean) => void>(() => {});
  useLayoutEffect(() => {
    const nav = trackOf(ref.current);
    if (!nav) return;
    const style = nav.style;
    // the user may move the tabs about, so they are asked for anew
    let tabs = stopsOf(nav);
    const left = { x: 0, speed: 0 };
    const right = { x: 1, speed: 0 };
    const lift = { x: 0, speed: 0 };
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0, last = 0, target = -1;
    let lit: HTMLElement | undefined;
    let dragging = false;

    function draw() {
      const width = Math.max(0.75, right.x - left.x);
      const center = (left.x + right.x) / 2;
      const stretch = Math.min(1.7, width + lift.x * 0.06);
      const start = Math.max(-0.04, Math.min(tabs.length - stretch + 0.04, center - stretch / 2));
      const height = Math.min(1.19, Math.max(0.8, 1 + lift.x * 0.18 - (width - 1) * 0.36));
      style.setProperty("--slide", start * 100 + "%");
      style.setProperty("--stretch", String(stretch));
      style.setProperty("--lift", String(height));
      const nearest = target < 0 ? undefined : tabs[Math.max(0, Math.min(tabs.length - 1, Math.floor(center)))];
      if (lit !== nearest) {
        lit?.removeAttribute("data-lit");
        nearest?.setAttribute("data-lit", "");
        lit = nearest;
      }
    }

    function snap() {
      Object.assign(left, { x: target, speed: 0 });
      Object.assign(right, { x: target + 1, speed: 0 });
      Object.assign(lift, { x: 0, speed: 0 });
      draw();
    }

    function tick(now: number) {
      const dt = Math.min(0.032, Math.max(0, (now - last) / 1000));
      last = now;
      const forward = target > left.x;
      const damping = dragging ? 0.62 : 0.56;
      const error = advance(left, target, forward ? 200 : 520, damping, dt)
        + advance(right, target + 1, forward ? 520 : 200, damping, dt)
        + advance(lift, dragging ? 1 : 0, 420, 0.48, dt);
      frame = 0;
      if (error < 0.003 && !dragging) return snap();
      draw();
      if (error >= 0.003) frame = requestAnimationFrame(tick);
    }

    move.current = (index, held) => {
      const first = target < 0;
      tabs = stopsOf(nav);
      target = index;
      dragging = held;
      // Search has its own button. Fade the indicator in place, never slide to tab -1.
      if (index < 0) {
        cancelAnimationFrame(frame);
        frame = 0;
        lit?.removeAttribute("data-lit");
        lit = undefined;
        return;
      }
      if (first || reduced.matches || document.documentElement.hasAttribute("data-reduce-effects")) {
        cancelAnimationFrame(frame);
        frame = 0;
        return snap();
      }
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    };
    return () => cancelAnimationFrame(frame);
  }, [ref]);

  useLayoutEffect(() => move.current(selected, false), [selected]);
  return (index: number, held: boolean) => move.current(index, held);
}
