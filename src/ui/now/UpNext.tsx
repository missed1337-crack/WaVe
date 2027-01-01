import type { JSX } from "react";
import { Cover } from "../components/Cover";
import { useTranslation } from "../ports/i18n";
import { playerEngine, usePlayerStore } from "../ports/player";
import styles from "./Now.module.css";

const SHOWN = 4;

/** What plays after this song, beside its cover while there are no words to show. */
export function UpNext(): JSX.Element | null {
  const { t } = useTranslation();
  const queue = usePlayerStore((state) => state.queue);
  const at = usePlayerStore((state) => state.currentIndex);
  const next = queue.slice(at + 1, at + 1 + SHOWN);
  if (next.length === 0) return null;
  return (
    <div className={styles.next}>
      <h2>{t("ui.now.next")}</h2>
      {next.map((track, index) => (
        <button key={`${track.id}|${index}`} type="button" onClick={() => playerEngine.playQueueIndex(at + 1 + index)}>
          <Cover src={track.coverUrl ?? ""} size={48} radius={16} />
          <span>
            <b>{track.title}</b>
            <small>{track.artists}</small>
          </span>
        </button>
      ))}
    </div>
  );
}
