import { useEffect, useRef, useState, type CSSProperties, type JSX } from "react";
import { IconButton } from "../components/IconButton";
import { Icon } from "../icons/Icon";
import { useCoverSrc } from "../ports/covers";
import { useTranslation } from "../ports/i18n";
import { lyricsCommands } from "../ports/lyrics";
import { phone } from "../ports/platform";
import { usePlayerStore, type Track } from "../ports/player";
import { ArtistLinks } from "../shell/ArtistLinks";
import { SwarmAnchor } from "../swarm/SwarmAnchor";
import { useSwarm } from "../swarm/swarmStore";
import { useBreath } from "./breath";
import { NowLines } from "./NowLines";
import { NowPhone } from "./NowPhone";
import { UpNext } from "./UpNext";
import { widestWord } from "./wordWidth";
import styles from "./Now.module.css";

function NowCover({ track }: { track: Track }): JSX.Element {
  const alive = useSwarm((state) => state.alive);
  const settled = useSwarm((state) => state.settled);
  const [held, setHeld] = useState(false);
  const picture = useRef<HTMLImageElement>(null);
  const src = useCoverSrc(track.coverUrl, 560);
  useBreath(picture);
  return (
    <div
      className={styles.cover}
      onPointerDown={() => setHeld(true)}
      onPointerUp={() => setHeld(false)}
      onPointerCancel={() => setHeld(false)}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
    >
      {track.coverUrl ? <SwarmAnchor rank={2} shape={{ kind: "cover", src: track.coverUrl, round: 0.07, relief: 110 }} className={styles.place} /> : null}
      <img ref={picture} src={src} alt="" draggable={false} data-shown={!alive || (settled === track.coverUrl && !held) ? "" : undefined} />
    </div>
  );
}

/** What plays now, as a page of its own: the swarm under the app lies down into the cover of the song. */
export function Now({ onClose }: { onClose(): void }): JSX.Element | null {
  const track = usePlayerStore((state) => state.currentTrack);
  useEffect(() => {
    if (track) lyricsCommands.follow(track);
  }, [track]);
  if (!track) return null;
  return phone ? <NowPhone track={track} onClose={onClose} /> : <NowDesk track={track} onClose={onClose} />;
}

function NowDesk({ track, onClose }: { track: Track; onClose(): void }): JSX.Element {
  const { t } = useTranslation();
  const setFullscreen = usePlayerStore((state) => state.setFullscreen);
  return (
    <section className={styles.now} aria-label={t("ui.now.title")} data-now-page="">
      <header className={styles.head}>
        <IconButton icon="chevron-down" label={t("ui.now.close")} className={styles.round} onClick={onClose} />
        <button type="button" className={styles.full} onClick={() => setFullscreen(true)}>
          <Icon name="now-playing" size={18} />
          {t("ui.now.full")}
        </button>
      </header>
      <NowCover track={track} />
      <div className={styles.about} key={track.id}>
        <div className={styles.names}>
          <h1 className={styles.title} style={{ "--long": Math.min(1, track.title.length / 34), "--word": widestWord(track.title) } as CSSProperties}>
            {track.title}
          </h1>
          <p className={styles.artist}>
            <ArtistLinks track={track} />
          </p>
        </div>
        <NowLines trackId={track.id} otherwise={<UpNext />} />
      </div>
    </section>
  );
}
