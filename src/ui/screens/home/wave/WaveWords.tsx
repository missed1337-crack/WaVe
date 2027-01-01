import { useState, type CSSProperties, type JSX, type RefObject } from "react";
import { useTranslation } from "../../../ports/i18n";
import { dayPart, phraseKeys, usePhraseTurns } from "./phrases";
import styles from "./WaveHero.module.css";

/** The large words over the wave: two lines that roll to the next phrase. */
export function WaveWords({ id, hero }: { id: string; hero: RefObject<HTMLElement | null> }): JSX.Element {
  const { t } = useTranslation();
  const [keys] = useState(() => phraseKeys(dayPart(new Date().getHours())));
  const { at, from, back } = usePhraseTurns(hero, keys.length);
  const lines = (index: number) => t(`ui.home.hero.${keys[index]}`).split("\n");
  const now = lines(at);
  const before = from === null ? null : lines(from);
  return (
    <h2 id={id} className={styles.title} data-zone="title" data-back={back ? "" : undefined}>
      {now.map((text, row) => (
        <span key={row} style={{ "--word": row } as CSSProperties}>
          <span key={at} className={before ? styles.coming : undefined}>
            {text}
          </span>{" "}
          {before ? (
            <span key={`from-${from}`} className={styles.leaving} aria-hidden="true">
              {before[row]}
            </span>
          ) : null}
        </span>
      ))}
    </h2>
  );
}
