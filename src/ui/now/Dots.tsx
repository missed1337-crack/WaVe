import { useEffect, useRef, type CSSProperties, type JSX } from "react";
import { useReducedEffects } from "../effects";
import { usePlaying } from "../ports/player";
import { subscribeSpectrum } from "../ports/sound";
import { isWindowVisible } from "../ports/window";
import { createPulse } from "../screens/home/wave/pulse";
import { drawDots } from "./halftone";
import styles from "./Glow.module.css";

/** Enough for dots that drift; the swarm beside it takes the full rate. */
const FRAME_MS = 1000 / 40;
const MAX_RATIO = 2;

/** The picture of a progress bar. It draws while the music plays and once after every change. */
export function Dots({ share, cell, className }: { share: number; cell: number; className?: string }): JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null);
  const goal = useRef(share);
  const redraw = useRef<() => void>(() => undefined);
  const playing = usePlaying();
  const calm = useReducedEffects();
  goal.current = share;

  useEffect(() => {
    const node = canvas.current;
    const context = node?.getContext("2d");
    if (!node || !context) return;
    const pulse = createPulse();
    const running = playing && !calm;
    const stop = running ? subscribeSpectrum(({ bands, wave, sampleRate }) => pulse.hear(bands, wave, sampleRate)) : undefined;
    let shown = goal.current;
    let time = 0;
    let handle = 0;
    let last = 0;
    const draw = () => {
      const { color, accentColor } = getComputedStyle(node);
      const bar = { width: node.clientWidth, height: node.clientHeight, cell, share: shown, time, bass: pulse.now.beat, kick: pulse.now.kick };
      drawDots(context, bar, { ink: color, song: accentColor === "auto" ? color : accentColor });
    };
    const size = () => {
      const ratio = Math.min(MAX_RATIO, window.devicePixelRatio || 1);
      node.width = Math.max(1, Math.round(node.clientWidth * ratio));
      node.height = Math.max(1, Math.round(node.clientHeight * ratio));
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      draw();
    };
    const tick = (at: number) => {
      const settling = Math.abs(goal.current - shown) > 0.0004;
      handle = running || settling ? requestAnimationFrame(tick) : 0;
      if (at - last < FRAME_MS || !isWindowVisible()) return;
      const seconds = Math.min(0.1, last ? (at - last) / 1000 : 0.025);
      last = at;
      time += seconds;
      pulse.step(seconds);
      shown += (goal.current - shown) * (calm ? 1 : Math.min(1, seconds * 9));
      draw();
    };
    redraw.current = () => {
      if (!handle) handle = requestAnimationFrame(tick);
    };
    const watcher = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(size);
    watcher?.observe(node);
    size();
    if (running) handle = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(handle);
      redraw.current = () => undefined;
      watcher?.disconnect();
      stop?.();
    };
  }, [playing, calm, cell]);
  useEffect(() => redraw.current(), [share]);

  return <canvas ref={canvas} className={className} aria-hidden="true" />;
}

/** The soft light under them, up to the same share. */
export const Glow = ({ share }: { share: number }): JSX.Element => <span className={styles.glow} style={{ "--share": `${share * 100}%` } as CSSProperties} />;
