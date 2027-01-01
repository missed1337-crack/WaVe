import { useLayoutEffect, useRef, useState, type JSX, type ReactNode } from "react";
import styles from "./Marquee.module.css";

const DWELL_MS = 1200;
const SPEED_PX_PER_S = 30;
export const MARQUEE_GAP_PX = 40;

export interface MarqueeProps {
  /** What the line says: a new one is measured afresh and starts from its beginning. */
  id: string;
  /** Called a second time for the copy that follows the text around, which must hold nothing focusable. */
  children: (copy: boolean) => ReactNode;
}

/** One line of text that moves round and round when it does not fit, and stands still when it does. */
export function Marquee({ id, children }: MarqueeProps): JSX.Element {
  const box = useRef<HTMLSpanElement>(null);
  const track = useRef<HTMLSpanElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const reached = useRef({ id, time: 0 });
  const [shift, setShift] = useState(0);

  useLayoutEffect(() => {
    const outer = box.current;
    if (!outer) return;
    let live = true;
    const measure = () => {
      const width = text.current?.offsetWidth ?? 0;
      const { paddingInlineStart, paddingInlineEnd } = getComputedStyle(outer);
      const room = outer.clientWidth - (parseFloat(paddingInlineStart) || 0) - (parseFloat(paddingInlineEnd) || 0);
      if (live) setShift(width > room + 1 && !still() ? width + MARQUEE_GAP_PX : 0);
    };
    measure();
    // the first song may be measured before its font is there
    void document.fonts?.ready.then(measure);
    if (typeof ResizeObserver === "undefined") return () => void (live = false);
    const observer = new ResizeObserver(measure);
    observer.observe(outer);
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [id]);

  useLayoutEffect(() => {
    if (shift === 0 || !track.current?.animate) return;
    // not a CSS animation: the lighter look turns those off, and this one costs nothing to draw
    const run = track.current.animate([{ transform: "none" }, { transform: `translateX(${-shift}px)` }], {
      duration: (shift / SPEED_PX_PER_S) * 1000,
      delay: DWELL_MS,
      iterations: Infinity,
    });
    if (reached.current.id === id) run.currentTime = reached.current.time;
    return () => {
      reached.current = { id, time: Number(run.currentTime ?? 0) };
      run.cancel();
    };
  }, [shift, id]);

  return (
    <span ref={box} className={styles.box} data-moving={shift > 0 ? "" : undefined}>
      <span ref={track} className={styles.track}>
        <span ref={text}>{children(false)}</span>
        {shift > 0 ? (
          <span aria-hidden="true" style={{ paddingInlineStart: MARQUEE_GAP_PX }}>
            {children(true)}
          </span>
        ) : null}
      </span>
    </span>
  );
}

const still = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
