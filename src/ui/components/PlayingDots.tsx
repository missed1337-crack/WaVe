import type { CSSProperties, JSX } from "react";
import styles from "./PlayingDots.module.css";

/** How long each column takes; no two of them meet. */
const BEATS = [0.92, 0.7, 1.08, 0.8];

/** The song that plays now: four columns of dots that rise and fall. */
export function PlayingDots({ still }: { still: boolean }): JSX.Element {
  return (
    <span className={styles.dots} data-still={still ? "" : undefined} aria-hidden="true">
      {BEATS.map((seconds, index) => (
        <i key={index} style={{ "--beat": `${seconds}s`, "--from": `${-index * 0.31}s` } as CSSProperties} />
      ))}
    </span>
  );
}
