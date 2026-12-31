import { useRef, useState, type CSSProperties, type JSX, type KeyboardEvent, type PointerEvent } from "react";
import { BUILT_IN_PRESETS, EQ_FREQUENCIES, FLAT } from "@/features/sound/lib/eq";
import { shapeSong, useSong } from "./song";
import type { Texts } from "./texts";
import styles from "./scenes.module.css";

const MOST = 12;
const WIDTH = 1000;
const HEIGHT = 300;
const PRESETS = ["bass_boost", "phonk", "vocal", "slowed_reverb", "nightcore"] as const;
export type SitePreset = (typeof PRESETS)[number];

const xOf = (index: number) => ((index + 0.5) * WIDTH) / EQ_FREQUENCIES.length;
const yOf = (gain: number) => HEIGHT / 2 - (gain / MOST) * (HEIGHT / 2 - 26);
const named = (hz: number) => (hz < 1000 ? String(hz) : `${hz / 1000}k`);

/** One smooth line through the ten points. */
function curve(gains: number[]): string {
  const points = [[0, yOf(gains[0])], ...gains.map((gain, index) => [xOf(index), yOf(gain)]), [WIDTH, yOf(gains[gains.length - 1])]];
  return points.reduce((path, [x, y], index) => {
    if (index === 0) return `M${x} ${y}`;
    const [fromX, fromY] = points[index - 1];
    const middle = (fromX + x) / 2;
    return `${path}C${middle} ${fromY} ${middle} ${y} ${x} ${y}`;
  }, "");
}

/** Ten points to pull; while the song plays they change how it sounds. */
export function Equalizer({ t }: { t: Texts }): JSX.Element {
  const { gains: chosen, playing } = useSong();
  const gains = chosen ?? FLAT;
  const field = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<number | null>(null);
  const preset = PRESETS.find((id) => BUILT_IN_PRESETS[id].every((gain, index) => gain === gains[index]));
  const set = (index: number, gain: number) => {
    const next = [...gains];
    next[index] = Math.round(Math.max(-MOST, Math.min(MOST, gain)));
    shapeSong(next);
  };
  const pull = (event: PointerEvent, index: number) => {
    const box = field.current?.getBoundingClientRect();
    if (box) set(index, ((0.5 - (event.clientY - box.top) / box.height) * MOST) / (0.5 - 26 / HEIGHT));
  };
  const grab = (event: PointerEvent<HTMLButtonElement>, index: number) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    setHeld(index);
    pull(event, index);
  };
  const press = (event: KeyboardEvent, index: number) => {
    const step = { ArrowUp: 1, ArrowDown: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    set(index, gains[index] + step);
  };
  const line = curve(gains);
  return (
    <div className={styles.equalizer} data-playing={playing || undefined}>
      <div ref={field} className={styles.field}>
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="wave-eq" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#5b9dff" stopOpacity="0.55" />
              <stop offset="1" stopColor="#5b9dff" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`${line}V${HEIGHT}H0Z`} fill="url(#wave-eq)" />
          <path d={line} className={styles.line} />
        </svg>
        {gains.map((gain, index) => (
          <button
            key={EQ_FREQUENCIES[index]}
            type="button"
            role="slider"
            aria-orientation="vertical"
            aria-label={`${named(EQ_FREQUENCIES[index])} Hz`}
            aria-valuemin={-MOST}
            aria-valuemax={MOST}
            aria-valuenow={gain}
            data-held={held === index || undefined}
            style={{ left: `${xOf(index) / 10}%`, "--at": `${(yOf(gain) / HEIGHT) * 100}%` } as CSSProperties}
            onPointerDown={(event) => grab(event, index)}
            onPointerMove={(event) => held === index && pull(event, index)}
            onPointerUp={() => setHeld(null)}
            onPointerCancel={() => setHeld(null)}
            onKeyDown={(event) => press(event, index)}
          >
            <i>{gain > 0 ? `+${gain}` : gain}</i>
          </button>
        ))}
      </div>
      <div className={styles.hertz} aria-hidden="true">
        {EQ_FREQUENCIES.map((hz) => (
          <span key={hz}>{named(hz)}</span>
        ))}
      </div>
      <div className={styles.presets} role="group" aria-label={t.sound.presets}>
        <button type="button" aria-pressed={gains.every((gain) => gain === 0)} onClick={() => shapeSong(chosen ? null : FLAT)}>
          {t.sound.flat}
        </button>
        {PRESETS.map((id) => (
          <button key={id} type="button" aria-pressed={preset === id} onClick={() => shapeSong([...BUILT_IN_PRESETS[id]])}>
            {t.sound.names[id]}
          </button>
        ))}
      </div>
    </div>
  );
}
