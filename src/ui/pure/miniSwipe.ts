import { useRef, type PointerEvent } from "react";
import { reducedEffectsNow } from "../effects";
import { haptic } from "../ports/haptics";
import { playerEngine } from "../ports/player";
import { spring } from "./spring";

const CLAIM_PX = 8;
const OPEN_PX = 34;
const TURN_PX = 64;

interface Drag {
  id: number;
  x: number;
  y: number;
  axis?: "x" | "y";
}

/** The small player under the finger: up opens the large one, aside changes the song. */
export function useMiniSwipe(on: boolean, open: () => void) {
  const drag = useRef<Drag | null>(null);
  const claimed = useRef(false);
  if (!on) return {};
  const inner = (event: PointerEvent<HTMLElement>) => event.currentTarget.querySelector<HTMLElement>("[data-mini-open]");
  const finish = (event: PointerEvent<HTMLElement>) => {
    const held = drag.current;
    if (!held || held.id !== event.pointerId) return;
    drag.current = null;
    if (!held.axis) return;
    const x = event.clientX - held.x;
    const y = event.clientY - held.y;
    const node = inner(event);
    if (node) node.style.transform = "";
    if (event.type !== "pointerup") return;
    if (held.axis === "y") {
      if (y < -OPEN_PX) open();
      return;
    }
    const turned = Math.abs(x) > TURN_PX;
    if (turned) {
      haptic("tick");
      void (x < 0 ? playerEngine.skipNext() : playerEngine.skipPrevious());
    }
    if (reducedEffectsNow()) return;
    const from = turned ? (x < 0 ? 90 : -90) : x * 0.7;
    node?.animate([{ transform: `translateX(${from}px)`, opacity: turned ? 0 : 1 }, { transform: "none", opacity: 1 }], { duration: 460, easing: spring() });
  };
  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      claimed.current = false;
      if (event.isPrimary && event.button === 0) drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const held = drag.current;
      if (!held || held.id !== event.pointerId) return;
      const x = event.clientX - held.x;
      const y = event.clientY - held.y;
      if (!held.axis) {
        if (Math.max(Math.abs(x), Math.abs(y)) < CLAIM_PX) return;
        held.axis = Math.abs(x) > Math.abs(y) ? "x" : "y";
        claimed.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
      }
      const node = inner(event);
      if (node && held.axis === "x" && !reducedEffectsNow()) node.style.transform = `translateX(${x * 0.7}px)`;
    },
    onPointerUp: finish,
    onPointerCancel: finish,
    // the finger that pulled does not press what it ends on
    onClickCapture: (event: { detail: number; preventDefault(): void; stopPropagation(): void }) => {
      if (!claimed.current || event.detail === 0) return;
      claimed.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}
