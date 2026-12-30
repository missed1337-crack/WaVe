import { haptic } from "../ports/haptics";
import { stopsOf, trackOf, useTabSpring } from "./useTabSpring";
import { useLayoutEffect, useRef, type MouseEvent, type PointerEvent } from "react";

const POSITION_KEY = "waVe.phone.navigation-position";
const DRAG_THRESHOLD = 8;
/** A finger that rests this long on a tab lifts the drop of light; from then on it goes with the finger. */
const LIFT_MS = 170;

function readPosition(): number {
  try {
    const value = Number(localStorage.getItem(POSITION_KEY));
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
  } catch {
    return 0;
  }
}

function clampOffset(depth: number, limit: number): number {
  return Math.min(limit, Math.max(0, depth));
}

function travel(bar: HTMLElement): number {
  const header = bar.previousElementSibling;
  return Math.max(0, bar.offsetTop - (header instanceof HTMLElement ? header.offsetHeight : 0) - 4);
}

interface Drag {
  id: number;
  startY: number;
  startOffset: number;
  limit: number;
  startX: number;
  preview?: HTMLElement;
  tabs: HTMLElement[];
  axis?: "x" | "y";
  lifted?: boolean;
  timer?: number;
}

/** Moves the light of the phone's bar along its tabs; a bar that `floats` can be carried up and down, too. */
export function useTabBarDrag(selected: number, floats = true) {
  const ref = useRef<HTMLDivElement>(null);
  const moveHighlight = useTabSpring(ref, selected);
  const position = useRef(0);
  const offset = useRef(0);
  const drag = useRef<Drag | null>(null);
  const frame = useRef(0);
  const suppressClick = useRef(false);

  function paint(bar: HTMLElement) {
    bar.style.setProperty("--tabs-offset", String(-offset.current) + "px");
  }

  useLayoutEffect(() => {
    const bar = ref.current;
    if (!bar || !floats) return;
    position.current = readPosition();
    const update = () => {
      if (drag.current || !bar.offsetParent) return;
      offset.current = travel(bar) * position.current;
      paint(bar);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(bar);
    if (bar.offsetParent) observer.observe(bar.offsetParent);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame.current);
    };
  }, [floats]);

  /** The drop goes under the finger; the phone answers at every tab it comes to. */
  const slide = (gesture: Drag, x: number) => {
    const first = gesture.tabs[0].getBoundingClientRect();
    const index = clampOffset((x - first.left) / first.width - 0.5, gesture.tabs.length - 1);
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
      startOffset: offset.current,
      limit: floats ? travel(bar) : 0,
      startX: event.clientX,
      tabs: track && event.target instanceof Node && track.contains(event.target) ? stopsOf(track) : [],
    };
    drag.current = gesture;
    if (gesture.tabs.length)
      gesture.timer = window.setTimeout(() => {
        if (drag.current !== gesture || gesture.axis) return;
        gesture.lifted = true;
        bar.dataset.sliding = "";
        haptic("press");
        slide(gesture, gesture.startX);
      }, LIFT_MS);
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const gesture = drag.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    const distance = gesture.startY - event.clientY;
    const bar = event.currentTarget;
    if (!gesture.axis) {
      const dx = Math.abs(event.clientX - gesture.startX);
      if (Math.max(dx, Math.abs(distance)) < DRAG_THRESHOLD) return;
      if (!gesture.tabs.length && Math.abs(distance) < DRAG_THRESHOLD) return;
      if (!floats && !gesture.tabs.length) return;
      window.clearTimeout(gesture.timer);
      gesture.axis = gesture.tabs.length && (!floats || dx > Math.abs(distance)) ? "x" : "y";
      bar.setPointerCapture(event.pointerId);
      if (gesture.axis === "x") bar.dataset.sliding = "";
      else {
        delete bar.dataset.sliding;
        if (gesture.lifted) moveHighlight(selected, false);
        bar.dataset.dragging = "";
      }
    }
    if (gesture.axis === "x") {
      slide(gesture, event.clientX);
      return;
    }
    offset.current = clampOffset(gesture.startOffset + distance, gesture.limit);
    if (!frame.current) {
      frame.current = requestAnimationFrame(() => {
        frame.current = 0;
        paint(bar);
      });
    }
  };

  const finish = (event: PointerEvent<HTMLElement>) => {
    const gesture = drag.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    drag.current = null;
    window.clearTimeout(gesture.timer);
    if (!gesture.axis && !gesture.lifted) return;
    const bar = event.currentTarget;
    if (gesture.axis !== "y") {
      const target = gesture.preview;
      delete bar.dataset.sliding;
      moveHighlight(event.type === "pointerup" && target ? gesture.tabs.indexOf(target) : selected, false);
      // the click the finger itself makes comes after this one and must not count twice
      if (event.type === "pointerup" && !target?.hasAttribute("aria-current")) target?.click();
      suppressClick.current = true;
      return;
    }
    suppressClick.current = true;
    delete bar.dataset.dragging;
    cancelAnimationFrame(frame.current);
    frame.current = 0;

    const from = getComputedStyle(bar).transform;
    // Leave the mini player's controls reachable if the bar was dropped on top of them.
    const mini = bar.offsetParent?.querySelector("[data-island]")?.getBoundingClientRect();
    const baseTop = (bar.offsetParent?.getBoundingClientRect().top ?? 0) + bar.offsetTop;
    if (mini) {
      const above = baseTop + bar.offsetHeight - mini.top + 6;
      const below = baseTop - mini.bottom - 6;
      if (offset.current > below && offset.current < above) {
        const nearest = offset.current - below <= above - offset.current ? below : above;
        offset.current = clampOffset(nearest, gesture.limit);
      }
    }

    position.current = gesture.limit > 0 ? offset.current / gesture.limit : 0;
    paint(bar);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches && !document.documentElement.hasAttribute("data-reduce-effects")) {
      bar.animate([{ transform: from }, { transform: "translate3d(0," + -offset.current + "px,0)" }], { duration: 360, easing: "cubic-bezier(.22,1.22,.36,1)" });
    }
    try {
      localStorage.setItem(POSITION_KEY, String(position.current));
    } catch {
      // The panel remains movable when storage is disabled.
    }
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
