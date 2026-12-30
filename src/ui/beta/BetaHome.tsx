import { useMemo, useRef, type CSSProperties, type JSX, type ReactNode } from "react";
import { Cover } from "../components/Cover";
import { Icon } from "../icons/Icon";
import { useTranslation } from "../ports/i18n";
import { playSongs } from "../ports/homeShelves";
import { playMix, type HomeMix, type Track } from "../ports/recs";
import { mixText } from "../screens/home/homeModel";
import { useTrackMenu } from "../screens/entity/useTrackMenu";
import { ArtistLinks } from "../shell/ArtistLinks";
import { useSpin } from "./spin";
import styles from "./BetaHome.module.css";

/** Enough covers for one half of a moving row to be wider than any screen. */
const ROW_COVERS = 18;

function filled(tracks: readonly Track[], from: number): Array<{ track: Track; at: number }> {
  return Array.from({ length: ROW_COVERS }, (_, index) => {
    const at = (from + index) % tracks.length;
    return { track: tracks[at], at };
  });
}

function SpinningRow({ line, children }: { line: number; children: ReactNode }): JSX.Element {
  const row = useRef<HTMLDivElement>(null);
  useSpin(row, line === 0 ? 90 : 110, line === 0 ? 1 : -1);
  return (
    <div ref={row} className={styles.track} data-spin="">
      {children}
    </div>
  );
}

/** New music as two rows of covers that pass by, one against the other; a hand can turn either of them. */
export function CoverWall({ tracks }: { tracks: Track[] }): JSX.Element {
  const { t } = useTranslation();
  const menu = useTrackMenu();
  const rows = useMemo(() => [filled(tracks, 0), filled(tracks, Math.ceil(tracks.length / 2))], [tracks]);
  return (
    <section className={styles.wall} aria-label={t("ui.recs.home.discover")} data-reveal="">
      <h2 className={styles.heading}>{t("ui.recs.home.discover")}</h2>
      <div className={styles.rows}>
        {rows.map((row, line) => (
          <SpinningRow key={line} line={line}>
            {[0, 1].map((copy) => (
              <div key={copy} className={styles.half} aria-hidden={copy === 1 || undefined}>
                {row.map(({ track, at }, index) => (
                  <button
                    key={index}
                    type="button"
                    className={styles.cover}
                    tabIndex={copy === 1 || index >= tracks.length ? -1 : 0}
                    aria-label={`${track.title}, ${track.artists}`}
                    onClick={() => playSongs(tracks, at, "home:discover")}
                    onContextMenu={menu.onContextMenu(track)}
                  >
                    <Cover src={track.coverUrl} size={176} radius={30} />
                    <span className={styles.about} aria-hidden="true">
                      <b>{track.title}</b>
                      <i>{track.artists}</i>
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </SpinningRow>
        ))}
      </div>
      {menu.element}
    </section>
  );
}

/** How many of four columns the last tile takes, so that the grid ends straight. */
export function lastSpan(count: number, columns: number): number {
  const under = columns === 4 ? count - 4 : count - 2;
  if (under <= 0) return columns === 4 && count === 3 ? 2 : 1;
  return columns - ((under - 1) % columns);
}

/** The mixes as posters of different sizes in one grid. */
export function MixBoard({ mixes, onOpen }: { mixes: HomeMix[]; onOpen(mix: HomeMix): void }): JSX.Element {
  const { t } = useTranslation();
  const spans = { "--last": lastSpan(mixes.length, 4), "--last-phone": lastSpan(mixes.length, 2) } as CSSProperties;
  return (
    <section className={styles.board} style={spans} data-reveal="">
      {mixes.map((mix, index) => {
        const { title, subtitle } = mixText(mix, t);
        return (
          <article key={mix.id} className={styles.poster} data-tilt="" data-mix={mix.id}>
            <Cover src={mix.tracks[0].coverUrl} size={index === 0 ? 560 : 320} radius={0} />
            <span className={styles.number} aria-hidden="true">{index + 1}</span>
            <button type="button" className={styles.open} aria-label={title} onClick={() => onOpen(mix)} data-tour={index === 0 ? "mixes" : undefined} />
            <span className={styles.name}>
              <b>{title}</b>
              {subtitle ? <i>{subtitle}</i> : null}
            </span>
            <button type="button" className={styles.go} aria-label={`${t("ui.entity.play")}: ${title}`} onClick={() => playMix(mix.id, mix.tracks, 0)}>
              <Icon name="play" size={20} />
            </button>
          </article>
        );
      })}
    </section>
  );
}

/** Songs as a chart: a big number, the cover and the name. */
export function SongChart({ songs, onPlay }: { songs: Track[]; onPlay(index: number): void }): JSX.Element {
  const menu = useTrackMenu();
  return (
    <ol className={styles.chart}>
      {songs.map((track, index) => (
        <li key={track.id} className={styles.song} style={{ "--i": index } as CSSProperties} data-chart-song={track.id} onContextMenu={menu.onContextMenu(track)}>
          <button type="button" className={styles.open} aria-label={`${track.title}, ${track.artists}`} onClick={() => onPlay(index)} />
          <span className={styles.place} aria-hidden="true">{index + 1}</span>
          <Cover src={track.coverUrl} size={58} radius={18} />
          <span className={styles.words}>
            <b>{track.title}</b>
            <i>
              <ArtistLinks track={track} />
            </i>
          </span>
          <Icon name="play" size={20} className={styles.hint} />
        </li>
      ))}
      {menu.element}
    </ol>
  );
}
