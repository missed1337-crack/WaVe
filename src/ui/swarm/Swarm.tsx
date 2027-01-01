import { useEffect, useRef, useState, useSyncExternalStore, type JSX } from "react";
import { GLOWS, useBetaLook } from "../beta/betaStore";
import { useReducedEffects, useVisualQuality } from "../effects";
import { parseColor } from "../ports/appearance";
import { coverSrc } from "../ports/covers";
import { phone } from "../ports/platform";
import { usePlaying, usePlayingId } from "../ports/player";
import { subscribeSpectrum } from "../ports/sound";
import { isWindowVisible, onWindowVisibilityChange } from "../ports/window";
import { createPulse } from "../screens/home/wave/pulse";
import { useSongColour } from "../song/songColour";
import { createSwarm, type Beat } from "./engine";
import { blowSwarm, chosenAnchor, onBlow, useSwarm } from "./swarmStore";
import styles from "./Swarm.module.css";
import "./grain.css";

const GRAINS = { many: 160 * 160, usual: 112 * 112, few: 64 * 64 } as const;
const MAX_RATIO = 2;
/** From here on the real cover may take the place of its grains. */
const SETTLED_S = 1.15;
const PALE = [0.62, 0.68, 0.82];

function rgb(value: string | null, otherwise: readonly number[]): readonly number[] {
  try {
    const { r, g, b } = parseColor(value ?? "");
    return [r / 255, g / 255, b / 255];
  } catch {
    return otherwise;
  }
}

/** The pixels of a cover as a square of `side` cells, cut from its middle. */
async function readCover(src: string, side: number): Promise<TexImageSource | null> {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = coverSrc(src, 320, 1);
  try {
    await image.decode();
  } catch {
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = side;
  canvas.height = side;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  const cut = Math.min(image.naturalWidth, image.naturalHeight);
  context.imageSmoothingQuality = "high";
  context.drawImage(image, (image.naturalWidth - cut) / 2, (image.naturalHeight - cut) / 2, cut, cut, 0, 0, side, side);
  try {
    context.getImageData(0, 0, 1, 1);
  } catch {
    return null;
  }
  return canvas;
}

/** Every new song sends a ring through the swarm from its cover in the player. */
function useSongRing(): void {
  const song = usePlayingId();
  const last = useRef(song);
  useEffect(() => {
    if (last.current === song) return;
    last.current = song;
    const player = song ? document.querySelector("[data-island]")?.getBoundingClientRect() : null;
    if (player) blowSwarm({ x: player.left + player.height / 2, y: player.top + player.height / 2, force: 1.5 });
  }, [song]);
}

/** One swarm of grains under the whole app. Pages only say what it should be and where (SwarmAnchor). */
export function Swarm(): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const visible = useSyncExternalStore(onWindowVisibilityChange, isWindowVisible);
  const calm = useReducedEffects();
  const playing = usePlaying();
  const strong = useVisualQuality() === "visuals";
  const { glow, dust } = useBetaLook();
  const song = useSongColour((state) => state.dye);
  const [generation, setGeneration] = useState(0);
  useSongRing();
  const heard = useRef({ pulse: createPulse(), listening: false });
  const accent = useRef<readonly number[]>(PALE);
  accent.current = song ? song.thread : rgb(GLOWS[glow], PALE);

  useEffect(() => {
    heard.current.listening = playing && !calm && visible;
    if (!heard.current.listening) return;
    const { pulse } = heard.current;
    return subscribeSpectrum(({ bands, wave, sampleRate }) => pulse.hear(bands, wave, sampleRate));
  }, [playing, calm, visible]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = createSwarm(canvas, { grains: dust === "few" ? GRAINS.few : strong && !phone ? GRAINS.many : GRAINS.usual, calm, cover: readCover });
    if (!engine) return;
    useSwarm.setState({ alive: true });
    const { pulse } = heard.current;
    const beat: Beat = { bass: 0, high: 0, kick: 0 };
    const tone = { ink: [0.96, 0.96, 0.97] as readonly number[], accent: [...accent.current] };
    const every = 1000 / (strong ? 60 : 30) - 3;
    let handle = 0;
    let last = 0;
    let home = canvas.getBoundingClientRect();

    const readInk = () => (tone.ink = rgb(getComputedStyle(canvas).color, tone.ink));
    const size = () => {
      home = canvas.getBoundingClientRect();
      engine.resize(canvas.clientWidth, canvas.clientHeight, Math.min(MAX_RATIO, window.devicePixelRatio || 1));
    };
    const tick = (at: number) => {
      handle = requestAnimationFrame(tick);
      if (at - last < every || !isWindowVisible() || useSwarm.getState().covered) return;
      // without dust only what a page asks for is drawn: the figure, a cover, a word
      const idle = dust === "off" && useSwarm.getState().anchors.length === 0;
      if (idle !== canvas.hidden) canvas.hidden = idle;
      if (idle) return;
      const seconds = Math.min(0.05, last ? (at - last) / 1000 : 0.016);
      last = at;
      pulse.step(seconds);
      const { listening } = heard.current;
      const ease = Math.min(1, seconds * 24);
      beat.bass += ((listening ? pulse.now.beat * 0.35 + pulse.now.kick * 0.65 : 0) - beat.bass) * ease;
      beat.high += ((listening ? pulse.now.high : 0) - beat.high) * ease;
      beat.kick += ((listening ? pulse.now.kick : 0) - beat.kick) * Math.min(1, seconds * 40);
      let turning = false;
      tone.accent.forEach((value, index) => {
        const step = (accent.current[index] - value) * Math.min(1, seconds * 2.6);
        if (Math.abs(step) > 0.0008) turning = true;
        tone.accent[index] = value + step;
      });
      if (turning) engine.tones(tone);
      const { anchors } = useSwarm.getState();
      const anchor = chosenAnchor(anchors);
      if (anchors.length > 1) for (const other of anchors) engine.prepare(other.shape);
      if (anchor) {
        const place = anchor.element.getBoundingClientRect();
        engine.aim(anchor.shape, { x: place.left - home.left, y: place.top - home.top, width: Math.max(1, place.width), height: Math.max(1, place.height) });
      } else engine.aim(null, { x: 0, y: 0, width: canvas.clientWidth, height: canvas.clientHeight });
      engine.frame(seconds, beat);
      const settled = anchor?.shape.kind === "cover" && engine.arrived() && (calm || engine.age() > SETTLED_S) ? anchor.shape.src : null;
      if (settled !== useSwarm.getState().settled) useSwarm.setState({ settled });
    };
    const follow = (event: PointerEvent) => {
      engine.point(event.clientX - home.left, event.clientY - home.top, event.pointerType === "touch" ? 0.5 : 1);
      const anchor = chosenAnchor(useSwarm.getState().anchors);
      if (anchor?.shape.kind !== "cover") return;
      const place = anchor.element.getBoundingClientRect();
      const x = (event.clientX - place.left) / place.width - 0.5;
      const y = (event.clientY - place.top) / place.height - 0.5;
      const over = Math.abs(x) < 0.6 && Math.abs(y) < 0.6;
      engine.turn(over ? x * 0.9 : 0, over ? -y * 0.9 : 0);
    };
    const press = (event: PointerEvent) => engine.blow(event.clientX - home.left, event.clientY - home.top, 0.45);

    size();
    readInk();
    engine.tones(tone);
    const watcher = new ResizeObserver(size);
    watcher.observe(canvas);
    const themes = new MutationObserver(() => {
      readInk();
      engine.tones(tone);
    });
    themes.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "data-look", "data-theme", "data-black"] });
    const quiet = onBlow(({ x, y, force }) => engine.blow(x - home.left, y - home.top, force));
    if (!calm) {
      window.addEventListener("pointermove", follow, { passive: true });
      window.addEventListener("pointerdown", press, { passive: true });
    }
    const lost = (event: Event) => event.preventDefault();
    const restored = () => setGeneration((count) => count + 1);
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    handle = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(handle);
      quiet();
      watcher.disconnect();
      themes.disconnect();
      window.removeEventListener("pointermove", follow);
      window.removeEventListener("pointerdown", press);
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
      useSwarm.setState({ alive: false, settled: null });
      engine.dispose();
    };
  }, [calm, strong, generation, dust]);

  return <canvas ref={canvasRef} className={styles.swarm} data-swarm-field="" aria-hidden="true" />;
}
