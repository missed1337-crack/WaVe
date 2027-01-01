import { animate, motion, useMotionValue, useTransform } from "framer-motion";
import { useLayoutEffect, useRef, type JSX } from "react";
import { reducedEffectsNow } from "../effects";
import styles from "./Drop.module.css";

/** The end that goes ahead hurries, the other one is pulled after it: between two places the drop is long and thin. */
const AHEAD = { type: "spring", stiffness: 620, damping: 38, mass: 0.7 } as const;
const BEHIND = { type: "spring", stiffness: 190, damping: 21, mass: 0.8 } as const;
const CHOSEN = '[aria-current="page"], [aria-selected="true"], [aria-pressed="true"]';
/** At this length over its own the drop is at its thinnest. */
const THIN_AT_PX = 190;

/** The mark of the chosen entry of a list. It lies in the list and flows from one entry to the next like a drop. */
export function Drop({ at, axis = "y", className }: { at: string | null; axis?: "x" | "y"; className?: string }): JSX.Element {
  const mark = useRef<HTMLSpanElement>(null);
  const start = useMotionValue(0);
  const end = useMotionValue(0);
  const own = useRef(0);
  const shown = useRef<string | null>(null);
  const length = useTransform(() => Math.max(0, end.get() - start.get()));
  const thin = useTransform(() => 1 - 0.42 * Math.min(1, Math.max(0, length.get() - own.current) / THIN_AT_PX));

  useLayoutEffect(() => {
    const list = mark.current?.parentElement;
    if (!list) return;
    const place = (flow: boolean) => {
      const chosen = list.querySelector<HTMLElement>(CHOSEN);
      if (!chosen) {
        own.current = 0;
        start.jump(0);
        end.jump(0);
        return;
      }
      const from = axis === "y" ? chosen.offsetTop : chosen.offsetLeft;
      const size = axis === "y" ? chosen.offsetHeight : chosen.offsetWidth;
      const nowhere = own.current === 0;
      own.current = size;
      if (!flow || nowhere || reducedEffectsNow()) {
        start.jump(from);
        end.jump(from + size);
        return;
      }
      const forward = from > start.get();
      animate(start, from, forward ? BEHIND : AHEAD);
      animate(end, from + size, forward ? AHEAD : BEHIND);
    };
    place(shown.current !== null && shown.current !== at);
    shown.current = at;
    if (typeof ResizeObserver === "undefined") return;
    let first = true;
    const watcher = new ResizeObserver(() => {
      if (!first) place(false);
      first = false;
    });
    watcher.observe(list);
    return () => watcher.disconnect();
  }, [at, axis, start, end]);

  return (
    <motion.span
      ref={mark}
      aria-hidden="true"
      data-drop=""
      data-axis={axis}
      className={className ? `${styles.drop} ${className}` : styles.drop}
      style={axis === "y" ? { y: start, height: length, scaleX: thin } : { x: start, width: length, scaleY: thin }}
    />
  );
}
