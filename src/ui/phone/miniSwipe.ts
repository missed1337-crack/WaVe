import { useEffect, useRef, type RefObject } from "react";
import { haptic } from "../ports/haptics";
import { reducedEffectsNow } from "../effects";

const START_PX = 9;
/** Let go beyond this, the song changes; the finger is told when it gets there. */
const TURN_PX = 68;
const OPEN_PX = 34;
const FLING_PX_PER_MS = 0.5;
const OUT_MS = 170;

interface MiniSwipe {
  /** The box is on the page. */
  there: boolean;
  /** The whole player: it lifts under a finger that goes up. */
  box: RefObject<HTMLElement | null>;
  /** What goes aside with the finger. */
  song: RefObject<HTMLElement | null>;
  onNext(): void;
  onPrevious(): void;
  onOpen(): void;
}

/** The small player under the finger: aside for the next or the last song, up for the page of this one. */
export function useMiniSwipe({ there, box, song, ...actions }: MiniSwipe): void {
  const doing = useRef(actions);
  doing.current = actions;
  useEffect(() => {
    const node = box.current;
    if (!node) return;
    let start: { id: number; x: number; y: number; at: number } | null = null;
    let axis: "x" | "y" | null = null;
    let told = false;
    let moved = false;

    const draw = (x: number, y: number) => {
      if (song.current) {
        song.current.style.transform = x ? `translateX(${x}px)` : "";
        song.current.style.opacity = x ? String(Math.max(0.25, 1 - Math.abs(x) / 260)) : "";
      }
      node.style.translate = y ? `0 ${y}px` : "";
    };
    const back = (x: number, y: number) => {
      draw(0, 0);
      if (reducedEffectsNow()) return;
      const easing = "cubic-bezier(0.2, 1.5, 0.35, 1)";
      if (x) song.current?.animate([{ transform: `translateX(${x}px)` }, { transform: "none" }], { duration: 420, easing });
      if (y) node.animate([{ translate: `0 ${y}px` }, { translate: "0 0" }], { duration: 420, easing });
    };
    const down = (event: PointerEvent) => {
      if (!event.isPrimary || event.button !== 0) return;
      start = { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp };
      axis = null;
      told = false;
      moved = false;
    };
    const move = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return;
      const x = event.clientX - start.x;
      const y = event.clientY - start.y;
      if (!axis) {
        if (Math.hypot(x, y) < START_PX) return;
        axis = Math.abs(x) > Math.abs(y) ? "x" : "y";
        moved = true;
        node.setPointerCapture(event.pointerId);
      }
      const far = axis === "x" ? Math.abs(x) > TURN_PX : y < -OPEN_PX;
      if (far && !told) haptic("tick");
      told = far;
      if (axis === "x") draw(x, 0);
      else draw(0, y < 0 ? y * 0.55 : y * 0.12);
    };
    const up = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return;
      const x = event.clientX - start.x;
      const y = event.clientY - start.y;
      const speed = 1 / Math.max(1, event.timeStamp - start.at);
      const along = axis;
      start = null;
      if (!along) return;
      if (along === "y") {
        back(0, y < 0 ? y * 0.55 : y * 0.12);
        if (y < -OPEN_PX || (y < -START_PX && -y * speed > FLING_PX_PER_MS)) doing.current.onOpen();
        return;
      }
      if (Math.abs(x) < TURN_PX && Math.abs(x) * speed < FLING_PX_PER_MS) return back(x, 0);
      const side = Math.sign(x);
      // the song that comes enters from the side the finger came from
      node.dataset.from = side < 0 ? "right" : "left";
      const act = side < 0 ? doing.current.onNext : doing.current.onPrevious;
      const leaving = song.current;
      if (!leaving || reducedEffectsNow()) {
        draw(0, 0);
        return act();
      }
      leaving
        .animate([{ transform: `translateX(${x}px)` }, { transform: `translateX(${side * 110}%)`, opacity: 0 }], { duration: OUT_MS, easing: "ease-in" })
        .finished.then(
          () => {
            draw(0, 0);
            act();
          },
          () => draw(0, 0),
        );
    };
    const cancel = () => {
      start = null;
      draw(0, 0);
    };
    // the click that ends a drag is not a press
    const click = (event: MouseEvent) => {
      if (!moved || event.detail === 0) return;
      moved = false;
      event.preventDefault();
      event.stopPropagation();
    };
    node.addEventListener("pointerdown", down);
    node.addEventListener("pointermove", move);
    node.addEventListener("pointerup", up);
    node.addEventListener("pointercancel", cancel);
    node.addEventListener("click", click, true);
    return () => {
      node.removeEventListener("pointerdown", down);
      node.removeEventListener("pointermove", move);
      node.removeEventListener("pointerup", up);
      node.removeEventListener("pointercancel", cancel);
      node.removeEventListener("click", click, true);
    };
  }, [there, box, song]);
}
