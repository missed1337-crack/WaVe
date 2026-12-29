import { useEffect, useRef, useState, useSyncExternalStore, type JSX } from "react";
import { useEffectsStore, useReducedEffects, useVisualQuality } from "../../../effects";
import { soundGain, subscribeSpectrum } from "../../../ports/sound";
import { useCustomizationStore } from "../../../ports/settings";
import { usePlayerStore } from "../../../ports/player";
import { isWindowVisible, onWindowVisibilityChange } from "../../../ports/window";
import { phone } from "../../../ports/platform";
import { artistGenres, type WaveMode } from "../../../ports/recs";
import { drawEye, layDots, type Dots } from "./eye";
import { createMood, css, mix, moodColour, moodHint, type Rgb } from "./mood";
import { createPulse } from "./pulse";
import styles from "./WaveHero.module.css";

const FPS = phone ? 40 : 60;
const IDLE_FPS = 30;
const WEAK_FPS = 24;
const MAX_RATIO = 2;
const MORPH_S = 0.5;
/** From the colour of the theme to the colour of the music and back. */
const TINT_S = 1.4;
/** The ribbon at rest: neither flat nor jumping. */
const REST = { beat: 0.3, mid: 0.25, high: 0, kick: 0 };

/** Home closes when another section opens; the wave comes back in the colour and shape it had. */
const kept = { mood: createMood(), picture: { time: 4, morph: 0, tint: 0, ...REST }, trackId: undefined as string | undefined };

/** Any CSS colour as numbers: a theme may write it in ways only the browser reads. */
function rgbOf(colour: string): Rgb {
  const pixel = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!pixel) return [255, 255, 255];
  pixel.fillStyle = colour;
  pixel.fillRect(0, 0, 1, 1);
  const [red, green, blue] = pixel.getImageData(0, 0, 1, 1).data;
  return [red, green, blue];
}

export function WaveEye({ mode, playing }: { mode: WaveMode; playing: boolean }): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const windowVisible = useSyncExternalStore(onWindowVisibilityChange, isWindowVisible);
  const weak = useVisualQuality() === "performance";
  // a weak machine draws fewer pictures; it stands still only when that was asked for
  const asked = useEffectsStore((state) => state.look === "performance");
  const still = useReducedEffects() || asked;
  const [onScreen, setOnScreen] = useState(true);
  const moving = windowVisible && onScreen && !still;
  const goal = mode === "new" ? 1 : 0;
  // a colour chosen by hand stays; "as in the theme" lets the music choose
  const coloured = useCustomizationStore((state) => state.accent) === null;
  const track = usePlayerStore((state) => state.currentTrack);
  const trackId = track?.id;
  const title = track?.title ?? "";
  const artist = track?.artistList?.[0]?.name || (track?.artists ?? "");

  useEffect(() => {
    const feel = kept.mood;
    // only another song starts a new colour, not a return to Home or a pause
    if (kept.trackId !== trackId) {
      kept.trackId = trackId;
      feel.next();
      feel.hint(moodHint(title, []));
    }
    if (!trackId || !artist || !moving || !playing || moodHint(title, [])) return;
    const controller = new AbortController();
    void artistGenres(artist, controller.signal).then(
      (styles) => {
        if (!controller.signal.aborted) feel.hint(moodHint(title, styles));
      },
      () => {},
    );
    return () => controller.abort();
  }, [trackId, title, artist, moving, playing]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof IntersectionObserver === "undefined") return;
    const watcher = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting));
    watcher.observe(canvas);
    return () => watcher.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const now = kept.picture;
    let dots: Dots | null = null;
    let theme: Rgb = [255, 255, 255];
    let light = false;
    let shown = "";
    const feel = kept.mood;
    const pulse = createPulse();
    let listening = false;
    let handle = 0;
    let last = 0;

    const paint = () => {
      if (!dots) return;
      context.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
      const tone = moodColour(feel.now, light);
      const heart = mix(theme, tone.heart, now.tint);
      const edge = mix(theme, tone.edge, now.tint);
      const fill = context.createLinearGradient(0, canvas.clientHeight * 0.12, 0, canvas.clientHeight * 0.88);
      fill.addColorStop(0, css(edge));
      fill.addColorStop(0.5, css(heart));
      fill.addColorStop(1, css(edge));
      drawEye(context, dots, now, fill);
      const glow = canvas.previousElementSibling as HTMLElement | null;
      if (!glow) return;
      if (shown !== css(heart)) {
        shown = css(heart);
        glow.style.setProperty("--mood", shown);
      }
      const lift = listening ? now.beat ** 2 * 0.4 + now.kick * 0.6 : 0;
      glow.style.opacity = String(0.1 + lift * 0.62);
      glow.style.transform = `scale(${(0.86 + lift * 0.34).toFixed(3)})`;
    };
    const size = () => {
      const ratio = Math.min(MAX_RATIO, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio));
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      dots = layDots(canvas.clientWidth, canvas.clientHeight);
      paint();
    };
    const recolour = () => {
      theme = rgbOf(getComputedStyle(canvas).color);
      const ink = rgbOf(getComputedStyle(canvas.parentElement ?? canvas).color);
      light = ink[0] + ink[1] + ink[2] < 384;
      paint();
    };
    const tick = (at: number) => {
      handle = requestAnimationFrame(tick);
      if (at - last < 1000 / (weak ? WEAK_FPS : playing ? FPS : IDLE_FPS) - 2) return;
      const seconds = Math.min(0.1, last ? (at - last) / 1000 : 0.03);
      last = at;
      pulse.step(seconds);
      if (listening) feel.step(seconds);
      now.tint += ((listening && coloured && feel.known ? 1 : 0) - now.tint) * Math.min(1, seconds / TINT_S);
      const goalPulse = listening ? pulse.now : REST;
      now.time += seconds * (listening ? 0.9 + 1.5 * now.mid + 1.2 * now.beat + 4.6 * now.kick : 0.7);
      const step = seconds / MORPH_S;
      now.morph += Math.max(-step, Math.min(step, goal - now.morph));
      // the pulse is already eased; this only softens the change between resting and listening
      const ease = Math.min(1, seconds * (listening ? 40 : 4));
      for (const name of ["beat", "mid", "high", "kick"] as const) now[name] += (goalPulse[name] - now[name]) * ease;
      paint();
    };

    if (!moving) now.morph = goal;
    size();
    recolour();
    const watcher = new ResizeObserver(size);
    watcher.observe(canvas);
    // the accent is written on :root after this effect runs
    const paintWatcher = new MutationObserver(recolour);
    paintWatcher.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "data-look", "data-theme", "data-interface"] });
    const stop =
      moving && playing
        ? subscribeSpectrum(({ bands, wave, sampleRate }) => {
            listening = true;
            pulse.hear(bands, wave, sampleRate);
            feel.hear(wave, soundGain());
          })
        : null;
    if (moving) handle = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(handle);
      stop?.();
      watcher.disconnect();
      paintWatcher.disconnect();
    };
  }, [goal, moving, playing, weak, coloured]);

  return (
    <>
      <span className={styles.glow} aria-hidden="true" />
      <canvas ref={canvasRef} className={styles.eye} aria-hidden="true" />
    </>
  );
}
