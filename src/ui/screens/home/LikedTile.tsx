import type { JSX } from "react";
import { likesCover } from "../../ports/library";
import styles from "./LikedTile.module.css";

export function LikedTile({ size }: { size?: number }): JSX.Element {
  return (
    <span className={styles.tile} data-cover="square" style={size ? { width: size, height: size } : undefined} aria-hidden="true">
      <img className={styles.image} src={likesCover} alt="" draggable={false} />
    </span>
  );
}
