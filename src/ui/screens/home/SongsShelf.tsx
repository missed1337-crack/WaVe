import type { JSX } from "react";
import type { IconName } from "../../icons";
import type { Track } from "../../ports/recs";
import { SongChart } from "../../beta/BetaHome";
import { ShelfHeading } from "./ShelfHeading";
import type { Shelf } from "./useShelf";
import shelf from "./SavedShelf.module.css";
import styles from "./SongsShelf.module.css";

export interface SongsShelfProps {
  /** Names the shelf for tests and the e2e: songs, shuffle, like, style. */
  name: string;
  title: string;
  icon: IconName;
  shelf: Pick<Shelf, "round" | "arrived" | "busy" | "refresh">;
  songs: Track[];
  onPlay(index: number): void;
}

export function SongsShelf({ name, title, icon, shelf: state, songs, onPlay }: SongsShelfProps): JSX.Element {
  return (
    <section className={shelf.shelf} aria-label={title} data-shelf={name}>
      <ShelfHeading icon={icon} title={title} busy={state.busy} onRefresh={state.refresh} />
      <div key={state.round} className={styles.chart}>
        <SongChart songs={songs} onPlay={onPlay} />
      </div>
    </section>
  );
}
