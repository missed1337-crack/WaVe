import { useEffect, useRef, type RefObject } from "react";
import { DURATION_MS, EASE } from "../motion";
import { reducedEffectsNow } from "../effects";

const START_PX = 10;
const CLOSE_SHARE = 0.2;
const CLOSE_PX = 180;
const FLING_PX_PER_MS = 0.55;
/** A finger that stopped before it left did not throw. */
const FLING_WINDOW_MS = 90;

/** What has a drag of its own keeps it. */
const OWN_DRAG = '[role="slider"], input, textarea, select, canvas, [data-own-drag]';

interface Swipe {
  /** What moves with the finger. */
  panel: RefObject<HTMLElement | null>;
  /** Where the finger may start; the whole panel when left out. */
  grip?: string;
  enabled: boolean;
  /** How long it slides out; it must be gone before the owner takes it off the page. */
  leaveMs?: number;
  onClose(): void;
}

/** Closes a sheet of the phone by pulling it down: it follows the finger, and comes back when let go too early. */
export function useSwipeDown({ panel, grip, enabled, leaveMs = DURATION_MS.quick, onClose }: Swipe): void {
  const close = useRef(onClose);
  close.current = onClose;
  const leaving = useRef<Animation | null>(null);

  useEffect(() => {
    const node = panel.current;
    if (!enabled || !node) return;
    // opened again while it was still sliding out
    leaving.current?.cancel();
    leaving.current = null;
    node.style.transform = "";
    let start: { id: number; x: number; y: number } | null = null;
    let pulled: number | null = null;
    let trail: { at: number; y: number }[] = [];

    const settle = () => {
      const from = pulled;
      start = null;
      pulled = null;
      node.removeAttribute("data-pulled");
      node.style.transitionProperty = "";
      return from;
    };
    const back = () => {
      const from = settle();
      if (from === null) return;
      node.style.transform = "";
      if (from > 0 && !reducedEffectsNow())
        node.animate([{ transform: `translateY(${from}px)` }, { transform: "translateY(0)" }], {
          duration: DURATION_MS.base,
          easing: `cubic-bezier(${EASE.out.join(", ")})`,
        });
    };
    const down = (event: PointerEvent) => {
      if (!event.isPrimary || event.pointerType === "mouse") return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target || target.closest(OWN_DRAG) || (grip && !target.closest(grip))) return;
      start = { id: event.pointerId, x: event.clientX, y: event.clientY };
    };
    const move = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return;
      const across = Math.abs(event.clientX - start.x);
      const along = event.clientY - start.y;
      if (pulled === null) {
        if (across > START_PX || along < -START_PX) start = null;
        if (!start || along < START_PX || along < across) return;
        // from here on the finger is the sheet's: a button under it is not pressed
        node.setPointerCapture(event.pointerId);
        node.setAttribute("data-pulled", "");
        node.style.transitionProperty = "none";
        trail = [];
      }
      pulled = Math.max(0, along - START_PX);
      trail = [...trail.filter((point) => event.timeStamp - point.at < FLING_WINDOW_MS), { at: event.timeStamp, y: event.clientY }];
      node.style.transform = `translateY(${pulled}px)`;
    };
    const up = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return;
      if (pulled === null) {
        start = null;
        return;
      }
      const first = trail.find((point) => event.timeStamp - point.at < FLING_WINDOW_MS);
      const speed = first && event.timeStamp > first.at ? (event.clientY - first.y) / (event.timeStamp - first.at) : 0;
      if (speed < FLING_PX_PER_MS && pulled < Math.min(CLOSE_PX, node.offsetHeight * CLOSE_SHARE)) return back();
      const from = settle();
      const frames = [{ transform: `translateY(${from}px)` }, { transform: "translateY(100%)" }];
      leaving.current = node.animate(frames, { duration: leaveMs, easing: "cubic-bezier(0.3, 0.5, 0.6, 1)", fill: "forwards" });
      close.current();
    };
    node.addEventListener("pointerdown", down);
    node.addEventListener("pointermove", move);
    node.addEventListener("pointerup", up);
    node.addEventListener("pointercancel", back);
    return () => {
      node.removeEventListener("pointerdown", down);
      node.removeEventListener("pointermove", move);
      node.removeEventListener("pointerup", up);
      node.removeEventListener("pointercancel", back);
    };
  }, [panel, grip, enabled, leaveMs]);
}
