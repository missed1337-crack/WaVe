import { useMemo, useRef, type CSSProperties, type JSX, type ReactNode } from "react";
import { Cover } from "../components/Cover";
import { Icon } from "../icons/Icon";
import { PlayingDots } from "../components/PlayingDots";
import { useTranslation } from "../ports/i18n";
import { formatDuration } from "../ports/lyricsTools";
import { usePlaying, usePlayingId } from "../ports/player";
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

/** The mixes as a row of tall posters. One is open; the others are strips of grains until they are pointed at. */
export function MixBoard({ mixes, onOpen }: { mixes: HomeMix[]; onOpen(mix: HomeMix): void }): JSX.Element {
  const { t } = useTranslation();
  return (
    <section className={styles.board} data-reveal="">
      {mixes.map((mix, index) => {
        const { title, subtitle } = mixText(mix, t);
        return (
          <article key={mix.id} className={styles.poster} data-poster={mix.id}>
            <span className={styles.picture} data-grain="">
              <Cover src={mix.tracks[0].coverUrl} size={480} radius={0} />
            </span>
            <button type="button" className={styles.open} aria-label={title} onClick={() => onOpen(mix)} data-tour={index === 0 ? "mixes" : undefined} />
            <span className={styles.spine} aria-hidden="true">
              {title}
            </span>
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

/** Songs in columns of four, one screen of columns after another. */
export function SongChart({ songs, onPlay }: { songs: Track[]; onPlay(index: number): void }): JSX.Element {
  const menu = useTrackMenu();
  const current = usePlayingId();
  const playing = usePlaying();
  return (
    <ol className={styles.chart}>
      {songs.map((track, index) => (
        <li
          key={track.id}
          className={styles.song}
          style={{ "--i": index } as CSSProperties}
          data-song={track.id}
          data-current={track.id === current ? "" : undefined}
          onContextMenu={menu.onContextMenu(track)}
        >
          <button type="button" className={styles.open} aria-label={`${track.title}, ${track.artists}`} onClick={() => onPlay(index)} />
          <Cover src={track.coverUrl} size={56} radius={16} />
          <span className={styles.words}>
            <b>{track.title}</b>
            <i>
              <ArtistLinks track={track} />
            </i>
          </span>
          {track.id === current ? <PlayingDots still={!playing} /> : track.durationMs > 0 ? <time className={styles.length}>{formatDuration(track.durationMs)}</time> : null}
        </li>
      ))}
      {menu.element}
    </ol>
  );
}
