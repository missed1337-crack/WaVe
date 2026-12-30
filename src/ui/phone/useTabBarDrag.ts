import { haptic } from "../ports/haptics";
import { stopsOf, trackOf, useTabSpring } from "./useTabSpring";
import { useRef, type MouseEvent, type PointerEvent } from "react";

const DRAG_THRESHOLD = 8;
/** A finger that rests this long on a tab lifts the drop of light; from then on it goes with the finger. */
const LIFT_MS = 170;

function clamp(depth: number, limit: number): number {
  return Math.min(limit, Math.max(0, depth));
}

interface Drag {
  id: number;
  startY: number;
  startX: number;
  preview?: HTMLElement;
  tabs: HTMLElement[];
  moved?: boolean;
  lifted?: boolean;
  timer?: number;
}

/** Moves the light of the phone's bar along its tabs, under the finger. */
export function useTabBarDrag(selected: number) {
  const ref = useRef<HTMLDivElement>(null);
  const moveHighlight = useTabSpring(ref, selected);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);

  /** The drop goes under the finger; the phone answers at every tab it comes to. */
  const slide = (gesture: Drag, x: number) => {
    const first = gesture.tabs[0].getBoundingClientRect();
    const index = clamp((x - first.left) / first.width - 0.5, gesture.tabs.length - 1);
    moveHighlight(index, true);
    const under = gesture.tabs[Math.round(index)];
    if (gesture.preview && gesture.preview !== under) haptic("tick");
    gesture.preview = under;
  };

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (drag.current || !event.isPrimary || event.button !== 0) return;
    suppressClick.current = false;
    const bar = event.currentTarget;
    const track = trackOf(bar);
    const gesture: Drag = {
      id: event.pointerId,
      startY: event.clientY,
      startX: event.clientX,
      tabs: track && event.target instanceof Node && track.contains(event.target) ? stopsOf(track) : [],
    };
    drag.current = gesture;
    if (gesture.tabs.length)
      gesture.timer = window.setTimeout(() => {
        if (drag.current !== gesture || gesture.moved) return;
        gesture.lifted = true;
        bar.dataset.sliding = "";
        haptic("press");
        slide(gesture, gesture.startX);
      }, LIFT_MS);
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const gesture = drag.current;
    if (!gesture || gesture.id !== event.pointerId || !gesture.tabs.length) return;
    if (!gesture.moved) {
      if (Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) < DRAG_THRESHOLD) return;
      window.clearTimeout(gesture.timer);
      gesture.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      event.currentTarget.dataset.sliding = "";
    }
    slide(gesture, event.clientX);
  };

  const finish = (event: PointerEvent<HTMLElement>) => {
    const gesture = drag.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    drag.current = null;
    window.clearTimeout(gesture.timer);
    if (!gesture.moved && !gesture.lifted) return;
    const target = gesture.preview;
    delete event.currentTarget.dataset.sliding;
    moveHighlight(event.type === "pointerup" && target ? gesture.tabs.indexOf(target) : selected, false);
    // the click the finger itself makes comes after this one and must not count twice
    if (event.type === "pointerup" && !target?.hasAttribute("aria-current")) target?.click();
    suppressClick.current = true;
  };

  return {
    ref,
    onPointerDown,
    onPointerMove,
    onPointerUp: finish,
    onPointerCancel: finish,
    onLostPointerCapture: (event: PointerEvent<HTMLElement>) => {
      if (event.target === event.currentTarget) finish(event);
    },
    // a held link would bring up a menu of its own and take the finger away
    onContextMenu: (event: MouseEvent<HTMLElement>) => event.preventDefault(),
    onClickCapture: (event: MouseEvent<HTMLElement>) => {
      if (!suppressClick.current || event.detail === 0) return;
      event.preventDefault();
      event.stopPropagation();
      suppressClick.current = false;
    },
  };
}
