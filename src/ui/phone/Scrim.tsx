import type { JSX } from "react";
import { phone } from "../ports/platform";
import styles from "./phone.module.css";

/** Darkens the page under a bottom sheet and takes the tap that closes it, so nothing below is pressed too. */
export function Scrim({ state }: { state: "in" | "out" }): JSX.Element | null {
  return phone ? <div className={styles.scrim} data-state={state} aria-hidden="true" /> : null;
}
