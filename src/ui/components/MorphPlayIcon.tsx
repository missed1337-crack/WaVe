import type { JSX } from "react";
import styles from "./MorphPlayIcon.module.css";

/** A triangle centred by its box looks pushed to the left, so this one sits a little right of it. */
export const PLAY_PATH = "M7.7 6 L17.7 12 L7.7 18 Z";
export const PAUSE_PATH = "M6.8 6 L9.2 6 L9.2 18 L6.8 18 Z M14.8 6 L17.2 6 L17.2 18 L14.8 18 Z";

export function MorphPlayIcon({ playing, size }: { playing: boolean; size: number }): JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className={styles.icon} data-playing={playing ? "" : undefined}>
      <path className={styles.play} d={PLAY_PATH} fill="currentColor" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" />
      <path className={styles.pause} d={PAUSE_PATH} fill="currentColor" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" />
    </svg>
  );
}
