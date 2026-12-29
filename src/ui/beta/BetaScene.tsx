import { useEffect, useRef, useState, useSyncExternalStore, type JSX } from "react";
import { useReducedEffects, useVisualQuality } from "../effects";
import { parseColor } from "../ports/appearance";
import { usePlaying } from "../ports/player";
import { subscribeSpectrum } from "../ports/sound";
import { isWindowVisible, onWindowVisibilityChange } from "../ports/window";
import { createPulse } from "../screens/home/wave/pulse";
import { GLOWS, useBetaShown } from "./betaStore";
import { createSceneRenderer, type SceneId } from "./sceneShader";
import styles from "./beta.module.css";

const MAX_RATIO = 2;
const ENTER_S = 1.7;
const RED = [0.93, 0.12, 0.23];
const PALE = [0.55, 0.68, 1];
/** The scene goes on from where it was when Home is opened again. */
let clock = 3;

function rgb(value: string | null, otherwise: number[]): number[] {
  try {
    const { r, g, b } = parseColor(value ?? "");
    return [r / 255, g / 255, b / 255];
  } catch {
    return otherwise;
  }
}

export interface BetaSceneProps {
  scene: SceneId;
  /** The size of one dot's place, in pixels of the page. */
  cell?: number;
  className?: string;
  /** A small sample in the settings listens to no music and draws fewer pictures. */
  sample?: boolean;
}

export function BetaScene({ scene, cell = 4, className, sample = false }: BetaSceneProps): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const visible = useSyncExternalStore(onWindowVisibilityChange, isWindowVisible);
  const reduced = useReducedEffects();
  const playing = usePlaying();
  const strong = useVisualQuality() === "visuals";
  const [onScreen, setOnScreen] = useState(true);
  const [generation, setGeneration] = useState(0);
  const { glow } = useBetaShown();
  const listening = playing && !sample && !reduced;
  const moving = visible && onScreen && !reduced;
  const entered = useRef(0);

  useEffect(() => {
    entered.current = 0;
  }, [scene]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof IntersectionObserver === "undefined") return;
    const watcher = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting));
    watcher.observe(canvas);
    return () => watcher.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const renderer = canvas && createSceneRenderer(canvas, scene);
    if (!canvas || !renderer) return;
    const pulse = createPulse();
    const frame = { bass: 0, high: 0 };
    const look: [number, number] = [0, 0];
    const goal: [number, number] = [0, 0];
    const every = 1000 / (sample ? 20 : strong ? 60 : 30) - 2;
    let handle = 0;
    let last = 0;

    const paint = () => {
      const enter = reduced ? 1 : 1 - (1 - Math.min(1, entered.current)) ** 3;
      renderer.draw({ time: clock, bass: frame.bass, high: frame.high, look, enter });
    };
    const colour = () => {
      const ink = rgb(getComputedStyle(canvas).color, [0.96, 0.96, 0.98]);
      renderer.colours(ink, scene === "petals" ? RED : rgb(GLOWS[glow], PALE));
      if (!handle) paint();
    };
    const size = () => {
      const ratio = Math.min(MAX_RATIO, window.devicePixelRatio || 1);
      renderer.resize(Math.max(1, Math.round(canvas.clientWidth * ratio)), Math.max(1, Math.round(canvas.clientHeight * ratio)), Math.max(2, Math.round(cell * ratio)));
      if (!handle) paint();
    };
    const tick = (at: number) => {
      handle = requestAnimationFrame(tick);
      if (at - last < every) return;
      const seconds = Math.min(0.1, last ? (at - last) / 1000 : 0.016);
      last = at;
      pulse.step(seconds);
      const { beat, kick, high } = pulse.now;
      const ease = Math.min(1, seconds * 24);
      frame.bass += ((listening ? beat * 0.35 + kick * 0.65 : 0) - frame.bass) * ease;
      frame.high += ((listening ? high : 0) - frame.high) * ease;
      clock += seconds * (1 + frame.bass * 1.6);
      entered.current += seconds / ENTER_S;
      for (const axis of [0, 1]) look[axis] += (goal[axis] - look[axis]) * Math.min(1, seconds * 3.2);
      paint();
    };
    const follow = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      goal[0] = (event.clientX / window.innerWidth) * 2 - 1;
      goal[1] = 1 - (event.clientY / window.innerHeight) * 2;
    };

    if (reduced) entered.current = 1;
    size();
    colour();
    const watcher = new ResizeObserver(size);
    watcher.observe(canvas);
    const themes = new MutationObserver(colour);
    themes.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "data-look", "data-theme"] });
    const stop = moving && listening ? subscribeSpectrum(({ bands, wave, sampleRate }) => pulse.hear(bands, wave, sampleRate)) : null;
    if (moving) {
      handle = requestAnimationFrame(tick);
      if (!sample) window.addEventListener("pointermove", follow, { passive: true });
    }
    const lost = (event: Event) => event.preventDefault();
    const restored = () => setGeneration((count) => count + 1);
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    return () => {
      cancelAnimationFrame(handle);
      window.removeEventListener("pointermove", follow);
      stop?.();
      watcher.disconnect();
      themes.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
      renderer.dispose();
    };
  }, [scene, cell, glow, generation, listening, moving, reduced, sample, strong]);

  return <canvas ref={canvasRef} data-beta-scene={scene} className={className ? `${styles.scene} ${className}` : styles.scene} aria-hidden="true" />;
}
