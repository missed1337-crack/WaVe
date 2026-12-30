import { useEffect, type RefObject } from "react";
import { reducedEffectsNow } from "../effects";

const SLOP_PX = 5;
/** Far from both ends of an endless animation, so that it can be turned either way for days. */
const LAPS = 1000;
/** How long a thrown row takes to fall back to its own pace. */
const FADE_MS = 620;
const FASTEST = 60;
const LEAN_DEG = 26;

/** The pace after some time of settling from one pace to another. */
export function settled(from: number, to: number, ms: number): number {
  const now = to + (from - to) * Math.exp(-ms / FADE_MS);
  return Math.abs(now - to) < 0.03 ? to : now;
}

/**
 * A row of two equal halves that passes by for ever. It is caught by a finger or the mouse, dragged, thrown,
 * and goes on by itself; `pace` is 1 or -1, the way it goes when nobody touches it.
 */
export function useSpin(ref: RefObject<HTMLElement | null>, seconds: number, pace: 1 | -1): void {
  useEffect(() => {
    const row = ref.current;
    if (!row || typeof row.animate !== "function") return;
    const lap = seconds * 1000;
    const turn = row.animate([{ transform: "translateX(0)" }, { transform: "translateX(-50%)" }], { duration: lap, iterations: Infinity });
    turn.currentTime = lap * LAPS;
    const own = reducedEffectsNow() ? 0 : pace;
    let aim: number = own;
    let rate: number = own;
    let frame = 0;
    let last = 0;
    let drag: { id: number; x: number; time: number; moved: boolean; lastX: number; lastAt: number; speed: number } | null = null;
    let swallow = false;
    turn.playbackRate = rate;

    const perMs = () => row.scrollWidth / 2 / lap;
    const scale = () => row.getBoundingClientRect().width / (row.offsetWidth || 1) || 1;
    const lean = (speed: number) => row.style.setProperty("--spin", `${(Math.max(-1, Math.min(1, speed)) * LEAN_DEG).toFixed(1)}deg`);
    const tick = (at: number) => {
      frame = 0;
      rate = settled(rate, aim, Math.min(50, at - last));
      last = at;
      turn.playbackRate = rate;
      lean((rate - own) / 24);
      if (rate !== aim) frame = requestAnimationFrame(tick);
    };
    const settle = () => {
      last = performance.now();
      frame ||= requestAnimationFrame(tick);
    };

    const down = (event: PointerEvent) => {
      swallow = false;
      if (event.button !== 0 || !event.isPrimary) return;
      drag = { id: event.pointerId, x: event.clientX, time: Number(turn.currentTime), moved: false, lastX: event.clientX, lastAt: event.timeStamp, speed: 0 };
    };
    const move = (event: PointerEvent) => {
      if (!drag || drag.id !== event.pointerId) return;
      const dx = event.clientX - drag.x;
      if (!drag.moved) {
        if (Math.abs(dx) < SLOP_PX) return;
        drag.moved = true;
        drag.time = Number(turn.currentTime);
        drag.x = event.clientX;
        cancelAnimationFrame(frame);
        frame = 0;
        turn.playbackRate = 0;
        row.setPointerCapture(event.pointerId);
        return;
      }
      const toRate = -1 / (perMs() * scale());
      turn.currentTime = Math.max(0, drag.time + dx * toRate);
      const speed = ((event.clientX - drag.lastX) / Math.max(1, event.timeStamp - drag.lastAt)) * toRate;
      drag.speed = drag.speed * 0.6 + speed * 0.4;
      drag.lastX = event.clientX;
      drag.lastAt = event.timeStamp;
      lean(drag.speed / 24);
    };
    const up = (event: PointerEvent) => {
      if (!drag || drag.id !== event.pointerId) return;
      const { moved, speed, lastAt } = drag;
      drag = null;
      if (!moved) return;
      swallow = true;
      // a finger that stopped before it let go does not throw
      rate = event.timeStamp - lastAt > 90 ? 0 : Math.max(-FASTEST, Math.min(FASTEST, speed));
      settle();
    };
    const wheel = (event: WheelEvent) => {
      const by = event.shiftKey && event.deltaX === 0 ? event.deltaY : event.deltaX;
      if (Math.abs(by) <= Math.abs(event.shiftKey ? 0 : event.deltaY)) return;
      event.preventDefault();
      rate = Math.max(-FASTEST, Math.min(FASTEST, rate + by / 6));
      settle();
    };
    const click = (event: MouseEvent) => {
      if (!swallow) return;
      swallow = false;
      event.preventDefault();
      event.stopPropagation();
    };
    // a row under the pointer slows down and waits
    const wait = (event: Event) => {
      if (event instanceof PointerEvent && event.pointerType !== "mouse") return;
      aim = 0;
      settle();
    };
    const go = () => {
      aim = own;
      settle();
    };
    const listeners: Array<[string, (event: never) => void, AddEventListenerOptions?]> = [
      ["pointerdown", down],
      ["pointermove", move],
      ["pointerup", up],
      ["pointercancel", up],
      ["pointerenter", wait],
      ["pointerleave", go],
      ["focusin", (event: FocusEvent) => (event.target as Element).matches(":focus-visible") && wait(event)],
      ["focusout", go],
      ["wheel", wheel, { passive: false }],
      ["click", click, { capture: true }],
    ];
    for (const [name, run, options] of listeners) row.addEventListener(name, run as EventListener, options);
    return () => {
      cancelAnimationFrame(frame);
      turn.cancel();
      for (const [name, run, options] of listeners) row.removeEventListener(name, run as EventListener, options);
    };
  }, [ref, seconds, pace]);
}
