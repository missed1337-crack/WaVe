import { useEffect, useRef, type HTMLAttributes, type JSX } from "react";
import { createSwarm } from "@/ui/swarm/engine";
import type { Shape } from "@/ui/swarm/swarmStore";
import { calm } from "./motion";
import { bestPlace, places } from "./places";
import styles from "./welcome.module.css";

const INK = [0.96, 0.96, 0.97];
export const PALE = [0.62, 0.68, 0.82];
/** One grain for so many square pixels of the page. */
const ROOM = 42;
const LEAST_GRAINS = 12_000;
const MOST_GRAINS = 42_000;
const MAX_RATIO = 2;
const FRAME_MS = 1000 / 60 - 3;
/** There is no song on this page, so the figures breathe by themselves. */
const BREATH_S = 2.6;

interface PlaceProps extends HTMLAttributes<HTMLDivElement> {
  shape: Shape;
  tint?: readonly number[];
}

/** Says what the swarm is to be while this part of the page is read. */
export function Place({ shape, tint = PALE, ...rest }: PlaceProps): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  const place = useRef<{ element: HTMLElement; shape: Shape; tint: readonly number[] } | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    const mine = { element: ref.current, shape, tint };
    place.current = mine;
    places.add(mine);
    return () => void places.delete(mine);
  }, [shape, tint]);
  return <div ref={ref} aria-hidden="true" {...rest} />;
}

/** One swarm of grains under the whole page, the same one the player has. It flies from part to part as the page is read. */
export function Field(): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const still = calm();
    const grains = Math.round(Math.min(MOST_GRAINS, Math.max(LEAST_GRAINS, (innerWidth * innerHeight) / ROOM)));
    const engine = createSwarm(canvas, { grains, calm: still, cover: () => Promise.resolve(null) });
    if (!engine) return;
    const tone = { ink: INK, accent: [...PALE] };
    let handle = 0;
    let last = 0;
    let clock = 0;
    let current: HTMLElement | null = null;

    const size = () => engine.resize(canvas.clientWidth, canvas.clientHeight, Math.min(MAX_RATIO, devicePixelRatio || 1));
    const tick = (at: number) => {
      handle = requestAnimationFrame(tick);
      if (at - last < FRAME_MS || document.hidden) return;
      const seconds = Math.min(0.05, last ? (at - last) / 1000 : 0.016);
      last = at;
      clock += seconds;
      const all = [...places];
      const boxes = all.map(({ element }) => element.getBoundingClientRect());
      const index = bestPlace(
        boxes,
        canvas.clientHeight,
        all.findIndex(({ element }) => element === current),
      );
      const place = all[index];
      current = place?.element ?? null;
      // the next part is got ready while this one is read
      boxes.forEach((box, other) => box.top < canvas.clientHeight * 2.5 && box.bottom > -canvas.clientHeight && engine.prepare(all[other].shape));
      const box = boxes[index] ?? { left: 0, top: 0, width: canvas.clientWidth, height: canvas.clientHeight };
      engine.aim(place?.shape ?? null, { x: box.left, y: box.top, width: Math.max(1, box.width), height: Math.max(1, box.height) });
      const tint = place?.tint ?? PALE;
      let turning = false;
      tone.accent.forEach((value, part) => {
        const step = (tint[part] - value) * Math.min(1, seconds * 2.6);
        if (Math.abs(step) > 0.0008) turning = true;
        tone.accent[part] = value + step;
      });
      if (turning) engine.tones(tone);
      const breath = still ? 0 : Math.max(0, Math.sin((clock / BREATH_S) * Math.PI * 2)) ** 3;
      engine.frame(seconds, { bass: breath * 0.28, high: breath * 0.16, kick: 0 });
    };
    const follow = (event: PointerEvent) => engine.point(event.clientX, event.clientY, event.pointerType === "touch" ? 0.5 : 1);
    const press = (event: PointerEvent) => engine.blow(event.clientX, event.clientY, 0.9);

    size();
    engine.tones(tone);
    const sizes = new ResizeObserver(size);
    sizes.observe(canvas);
    if (!still) {
      addEventListener("pointermove", follow, { passive: true });
      addEventListener("pointerdown", press, { passive: true });
    }
    handle = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(handle);
      sizes.disconnect();
      removeEventListener("pointermove", follow);
      removeEventListener("pointerdown", press);
      engine.dispose();
    };
  }, []);
  return <canvas ref={ref} className={styles.field} aria-hidden="true" />;
}
