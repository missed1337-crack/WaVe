import { useEffect, useRef, useState, useSyncExternalStore, type JSX } from "react";
import { useReducedEffects, useVisualQuality } from "../effects";
import { parseColor } from "../ports/appearance";
import { usePlaying } from "../ports/player";
import { subscribeSpectrum } from "../ports/sound";
import { isWindowVisible, onWindowVisibilityChange } from "../ports/window";
import { createDotRenderer, DOT_BANDS, followBands } from "./dotShader";
import styles from "./Field.module.css";

const CELL_PX = 11;
const MAX_RATIO = 2;
const SETTLED = 0.004;

const GLOW = { dark: [0.58, 0.63, 0.46], light: [0.36, 0.42, 0.24] } as const;

function accentNow(): number[] {
  const value = getComputedStyle(document.documentElement).getPropertyValue("--n-accent").trim();
  try {
    const { r, g, b } = parseColor(value);
    return [r / 255, g / 255, b / 255];
  } catch {
    return [0.86, 0.93, 0.79];
  }
}

export function DotField({ dark }: { dark: boolean }): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const visible = useSyncExternalStore(onWindowVisibilityChange, isWindowVisible);
  const reduced = useReducedEffects();
  const playing = usePlaying();
  const fps = useVisualQuality() === "visuals" ? 60 : 30;
  const [generation, setGeneration] = useState(0);
  const memory = useRef({ bands: new Float32Array(DOT_BANDS), time: 0 });
  const moving = playing && visible && !reduced;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !visible) return;
    const renderer = createDotRenderer(canvas);
    if (!renderer) return;
    const { bands } = memory.current;
    let heard: Float32Array | null = null;
    let handle = 0;
    let last = 0;
    if (reduced) bands.fill(0);

    const paint = () => renderer.draw({ time: memory.current.time, bass: (bands[1] + bands[2] + bands[3]) / 3, live: 1, bands });
    const paintSoon = () => {
      renderer.colours(GLOW[dark ? "dark" : "light"], accentNow(), dark);
      if (!handle) paint();
    };
    const size = () => {
      const ratio = Math.min(MAX_RATIO, window.devicePixelRatio || 1);
      renderer.resize(Math.max(1, Math.round(canvas.clientWidth * ratio)), Math.max(1, Math.round(canvas.clientHeight * ratio)), CELL_PX * ratio);
      paintSoon();
    };
    const tick = (now: number) => {
      handle = requestAnimationFrame(tick);
      if (now - last < 1000 / fps - 2) return;
      const seconds = Math.min(0.1, last ? (now - last) / 1000 : 0.016);
      last = now;
      memory.current.time += seconds;
      followBands(bands, moving ? heard : null, seconds);
      paint();
      if (!moving && bands.every((level) => level < SETTLED)) {
        cancelAnimationFrame(handle);
        handle = 0;
      }
    };

    size();
    const watcher = new ResizeObserver(size);
    watcher.observe(canvas);
    // the accent is written on :root after this effect runs
    const paintWatcher = new MutationObserver(paintSoon);
    paintWatcher.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "data-look", "data-interface"] });
    const stop = moving ? subscribeSpectrum((frame) => (heard = frame.bands)) : null;
    if (!reduced) handle = requestAnimationFrame(tick);
    const lost = (event: Event) => event.preventDefault();
    const restored = () => setGeneration((count) => count + 1);
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    return () => {
      cancelAnimationFrame(handle);
      stop?.();
      watcher.disconnect();
      paintWatcher.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
      renderer.dispose();
    };
  }, [dark, fps, generation, moving, reduced, visible]);

  return (
    <div className={styles.dots} data-dots="">
      <canvas ref={canvasRef} />
    </div>
  );
}
