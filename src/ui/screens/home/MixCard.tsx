import type { JSX } from "react";
import { Cover } from "../../components/Cover";
import { Icon } from "../../icons/Icon";
import { useCoverFluidColors } from "../../ports/covers";
import type { HomeMix } from "../../ports/recs";
import { mosaicCovers } from "./homeModel";
import styles from "./MixCard.module.css";

export interface MixCardProps {
  mix: HomeMix;
  number: number;
  title: string;
  subtitle: string;
  onOpen(): void;
  onPlay(): void;
}

const DAILY_SIZE = 175;

export function MixCard({ mix, number, title, subtitle, onOpen, onPlay }: MixCardProps): JSX.Element {
  const size = DAILY_SIZE;
  const covers = mosaicCovers(mix.tracks);
  const cell = covers.length === 4 ? Math.floor(size / 2) : size;
  const { color1, logoColor } = useCoverFluidColors(covers[0]);

  return (
    <div
      className={styles.card}
      data-mix={mix.id}
      role="link"
      tabIndex={0}
      onClick={(event) => {
        // the second click of a double click plays instead of opening twice
        if (event.detail < 2) onOpen();
      }}
      onDoubleClick={onPlay}
      onKeyDown={(event) => {
        if (event.key === "Enter") onOpen();
      }}
    >
      <div className={styles.cover} style={{ width: size, height: size }}>
        <div className={styles.art} data-mosaic={covers.length === 4 ? "" : undefined}>
          {covers.map((url) => (
            <Cover key={url} src={url} size={cell} radius={0} />
          ))}
        </div>
        <div className={styles.shade} style={{ background: `linear-gradient(45deg, ${color1} 0%, rgb(0 0 0 / 0.2) 100%)` }} />
        <span className={styles.mark} style={{ color: logoColor }}>
          <Icon name="nuvo-mark" size={16} />
        </span>
        <span className={styles.word}>MIX</span>
        <span className={styles.number} data-mix-number>
          {number}
        </span>
      </div>
      <div className={styles.caption} data-float="">
        <span className={styles.title} data-tour={number === 1 ? "mixes" : undefined}>
          {title}
        </span>
        <span className={styles.subtitle}>{subtitle}</span>
      </div>
    </div>
  );
}
