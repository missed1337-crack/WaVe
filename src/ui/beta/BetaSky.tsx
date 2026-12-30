import type { JSX } from "react";
import styles from "./beta.module.css";

export function BetaSky(): JSX.Element {
  return (
    <div className={styles.sky} data-sky="">
      <i />
      <i />
    </div>
  );
}
