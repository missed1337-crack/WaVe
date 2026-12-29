import type { JSX, ReactNode } from "react";
import type { EqGains } from "../../ports/sound";
import styles from "./PresetTile.module.css";

/** Presets stand in even columns, whatever the length of their names. */
export function PresetGrid({ children, className, hidden }: { children: ReactNode; className?: string; hidden?: boolean }): JSX.Element {
  return (
    <div className={className ? `${styles.grid} ${className}` : styles.grid} hidden={hidden}>
      {children}
    </div>
  );
}

/** A preset with a hint of what it does above its name. */
export function PresetTile({ label, pressed, onClick, children }: { label: string; pressed: boolean; onClick?: () => void; children: ReactNode }): JSX.Element {
  return (
    <button type="button" className={styles.tile} aria-label={label} aria-pressed={pressed} title={label} onClick={onClick}>
      <span className={styles.hint} aria-hidden="true">
        {children}
      </span>
      <span className={styles.name}>{label}</span>
    </button>
  );
}

const WIDTH = 60;
const HEIGHT = 20;
/** A gentle preset is drawn larger than life: at its true size it would look flat. */
const GENTLE_DB = 4;

/** The shape of an equalizer preset, small enough for its button. */
export function PresetCurve({ gains }: { gains: EqGains }): JSX.Element {
  const step = WIDTH / (gains.length - 1);
  const scale = (HEIGHT / 2 - 1) / Math.max(GENTLE_DB, ...gains.map(Math.abs));
  const points = gains.map((db, index) => [index * step, HEIGHT / 2 - db * scale] as const);
  const line = points
    .map(([x, y], index) => {
      if (index === 0) return `M${x} ${y}`;
      const [beforeX, beforeY] = points[index - 1];
      const middle = (beforeX + x) / 2;
      return `C${middle} ${beforeY} ${middle} ${y} ${x} ${y}`;
    })
    .join("");
  return (
    <svg className={styles.curve} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
      <path d={line} />
    </svg>
  );
}
