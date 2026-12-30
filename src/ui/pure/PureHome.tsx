import { useEffect, useRef, useState, type CSSProperties, type JSX } from "react";
import { Cover } from "../components/Cover";
import { Icon } from "../icons/Icon";
import { useCoverFluidColors } from "../ports/covers";
import { playSongs } from "../ports/homeShelves";
import { useTranslation } from "../ports/i18n";
import { phone } from "../ports/platform";
import { playMix, type HomeMix, type Track } from "../ports/recs";
import { useTrackMenu } from "../screens/entity/useTrackMenu";
import { mixText } from "../screens/home/homeModel";
import { ShelfHeading } from "../screens/home/ShelfHeading";
import { ArtistLinks } from "../shell/ArtistLinks";
import styles from "./PureHome.module.css";

/** Turns a shelf by a page with the mouse; a finger or a trackpad needs no arrows. */
export function ShelfArrows(): JSX.Element {
  const { t } = useTranslation();
  const root = useRef<HTMLSpanElement>(null);
  const [ends, setEnds] = useState({ start: true, end: true });
  const row = () => root.current?.closest("section")?.querySelector<HTMLElement>("[data-scroll-x]") ?? null;
  useEffect(() => {
    let box: HTMLElement | null = null;
    const look = () => {
      if (!box) return;
      const start = box.scrollLeft < 4;
      const end = box.scrollLeft + box.clientWidth > box.scrollWidth - 4;
      setEnds((now) => (now.start === start && now.end === end ? now : { start, end }));
    };
    const size = new ResizeObserver(look);
    // a refreshed shelf brings a new row
    const find = () => {
      const now = row();
      if (now === box) return look();
      box?.removeEventListener("scroll", look);
      size.disconnect();
      box = now;
      box?.addEventListener("scroll", look, { passive: true });
      if (box) size.observe(box);
      look();
    };
    find();
    const section = root.current?.closest("section");
    const nodes = new MutationObserver(find);
    if (section) nodes.observe(section, { childList: true, subtree: true });
    return () => {
      nodes.disconnect();
      size.disconnect();
      box?.removeEventListener("scroll", look);
    };
  }, []);
  const turn = (way: 1 | -1) => {
    const box = row();
    box?.scrollBy({ left: way * box.clientWidth * 0.72, behavior: "smooth" });
  };
  return (
    <span ref={root} data-arrows="" className={styles.arrows} hidden={ends.start && ends.end}>
      <button type="button" aria-label={t("ui.nav.back")} disabled={ends.start} onClick={() => turn(-1)}>
        <Icon name="back" size={16} />
      </button>
      <button type="button" aria-label={t("ui.nav.forward")} disabled={ends.end} onClick={() => turn(1)}>
        <Icon name="forward" size={16} />
      </button>
    </span>
  );
}

const NEW_COVER = phone ? 152 : 176;

/** New music as a plain shelf of covers. */
export function NewCovers({ tracks }: { tracks: Track[] }): JSX.Element {
  const { t } = useTranslation();
  const menu = useTrackMenu();
  const title = t("ui.recs.home.discover");
  return (
    <section aria-label={title} data-shelf="discover">
      <ShelfHeading icon="album" title={title} />
      <div className={styles.row} data-scroll-x="">
        {tracks.map((track, index) => (
          <div key={track.id} className={styles.song} style={{ width: NEW_COVER }} data-song={track.id} onContextMenu={menu.onContextMenu(track)}>
            <button type="button" onClick={() => playSongs(tracks, index, "home:discover")}>
              <Cover src={track.coverUrl} size={NEW_COVER} radius={10} />
              <span className={styles.name}>{track.title}</span>
            </button>
            <span className={styles.by}>
              <ArtistLinks track={track} />
            </span>
          </div>
        ))}
      </div>
      {menu.element}
    </section>
  );
}

const PICK = phone ? 224 : 244;

function Pick({ mix, first, onOpen }: { mix: HomeMix; first: boolean; onOpen(): void }): JSX.Element {
  const { t } = useTranslation();
  const { title, subtitle } = mixText(mix, t);
  const { color1 } = useCoverFluidColors(mix.tracks[0]?.coverUrl);
  return (
    <article className={styles.pick} data-mix={mix.id} style={{ "--tone": color1, width: PICK } as CSSProperties}>
      <Cover src={mix.tracks[0]?.coverUrl ?? ""} size={PICK} radius={0} />
      <button type="button" className={styles.open} aria-label={title} onClick={onOpen} data-tour={first ? "mixes" : undefined} />
      <span className={styles.about}>
        <b>{title}</b>
        {subtitle ? <i>{subtitle}</i> : null}
      </span>
      <button type="button" className={styles.play} aria-label={`${t("ui.entity.play")}: ${title}`} onClick={() => playMix(mix.id, mix.tracks, 0)}>
        <Icon name="play" size={18} />
      </button>
    </article>
  );
}

/** The mixes as large cards, each in the colour of its cover. */
export function TopPicks({ mixes, onOpen }: { mixes: HomeMix[]; onOpen(mix: HomeMix): void }): JSX.Element {
  const { t } = useTranslation();
  const title = t("ui.pure.mixes");
  return (
    <section aria-label={title} data-shelf="mixes">
      <ShelfHeading icon="album" title={title} />
      <div className={styles.row} data-scroll-x="">
        {mixes.map((mix, index) => (
          <Pick key={mix.id} mix={mix} first={index === 0} onOpen={() => onOpen(mix)} />
        ))}
      </div>
    </section>
  );
}
