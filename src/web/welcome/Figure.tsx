import { useEffect, useRef, type JSX } from "react";
import { createSceneRenderer, type SceneId, type SceneRenderer } from "@/ui/beta/sceneShader";
import styles from "./welcome.module.css";

/** What the song in the window does right now; every figure on the page reads it. */
export const beat = { bass: 0, high: 0 };

const INK = [0.95, 0.955, 0.98];
const PALE = [0.62, 0.7, 0.95];
const RED = [0.93, 0.12, 0.23];
const FRAME_MS = 1000 / 40;
const ENTER_S = 1.6;
const MAX_RATIO = 1.75;

/** A figure takes the browser a moment to prepare, so they are made one by one, in the page's free time and before they are reached. */
let queue: Promise<void> = Promise.resolve();
const AHEAD = "900px";
const inTurn = (make: () => void): void => {
  queue = queue.then(
    () =>
      new Promise((resolve) => {
        const run = () => {
          make();
          resolve();
        };
        if (typeof requestIdleCallback === "function") requestIdleCallback(run, { timeout: 400 });
        else setTimeout(run, 60);
      }),
  );
};

/** The width at which the page takes its phone form. */
export const narrow = (): MediaQueryList => matchMedia("(width <= 900px)");

export const calm = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A phone gives a page only a few drawing contexts, so the figures of a row draw in turn on this one. */
let common: HTMLCanvasElement | null = null;

export interface FigureProps {
  scene: SceneId;
  /** The size of one dot's place, in pixels of the page. */
  cell?: number;
  /** One of many: draws through the shared context. */
  small?: boolean;
  className?: string;
}

/** One of the player's own figures. It gets a drawing context only once it is seen. */
export function Figure({ scene, cell = 5, small = false, className }: FigureProps): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const onto = small ? canvas.getContext("2d") : null;
    const surface = onto ? (common ??= document.createElement("canvas")) : canvas;
    const still = calm();
    const look: [number, number] = [0, 0];
    const goal = [0, 0];
    let renderer: SceneRenderer | null = null;
    let handle = 0;
    let last = 0;
    let time = 4;
    let entered = still ? 1 : 0;
    let gone = false;
    let visible = false;

    const paint = () => {
      if (!renderer) return;
      if (onto && (surface.width !== canvas.width || surface.height !== canvas.height)) {
        surface.width = canvas.width;
        surface.height = canvas.height;
      }
      renderer.draw({ time, bass: still ? 0 : beat.bass, high: still ? 0 : beat.high, look, enter: 1 - (1 - Math.min(1, entered)) ** 3 });
      if (!onto) return;
      onto.clearRect(0, 0, canvas.width, canvas.height);
      onto.drawImage(surface, 0, 0);
    };
    const size = () => {
      const ratio = Math.min(MAX_RATIO, devicePixelRatio || 1);
      const [width, height] = [canvas.clientWidth, canvas.clientHeight].map((side) => Math.max(1, Math.round(side * ratio)));
      if (onto) {
        canvas.width = width;
        canvas.height = height;
      }
      renderer?.resize(width, height, Math.max(2, Math.round(cell * ratio)));
      paint();
    };
    const tick = (at: number) => {
      handle = requestAnimationFrame(tick);
      if (at - last < FRAME_MS - 2) return;
      const seconds = Math.min(0.1, last ? (at - last) / 1000 : 0.016);
      last = at;
      time += seconds * (1 + beat.bass * 1.6);
      entered += seconds / ENTER_S;
      for (const axis of [0, 1]) look[axis] += (goal[axis] - look[axis]) * Math.min(1, seconds * 3.2);
      paint();
    };
    const follow = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const box = canvas.getBoundingClientRect();
      const aim = (value: number) => Math.max(-1, Math.min(1, value));
      goal[0] = aim((event.clientX - (box.left + box.width / 2)) / (innerWidth / 2));
      goal[1] = aim((box.top + box.height / 2 - event.clientY) / (innerHeight / 2));
    };
    const run = () => {
      cancelAnimationFrame(handle);
      handle = 0;
      last = 0;
      if (visible && renderer && !still) handle = requestAnimationFrame(tick);
    };
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        near.disconnect();
        inTurn(() => {
          if (gone) return;
          renderer = createSceneRenderer(surface, scene);
          renderer?.colours(INK, scene === "petals" ? RED : PALE);
          size();
          run();
        });
      },
      { root: canvas.closest(`.${styles.page}`), rootMargin: AHEAD },
    );
    near.observe(canvas);
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      run();
    });
    seen.observe(canvas);
    const sizes = new ResizeObserver(size);
    sizes.observe(canvas);
    addEventListener("pointermove", follow, { passive: true });
    return () => {
      gone = true;
      near.disconnect();
      cancelAnimationFrame(handle);
      removeEventListener("pointermove", follow);
      seen.disconnect();
      sizes.disconnect();
      renderer?.dispose();
    };
  }, [scene, cell, small]);

  return <canvas ref={ref} aria-hidden="true" className={className ? `${styles.figure} ${className}` : styles.figure} />;
}
