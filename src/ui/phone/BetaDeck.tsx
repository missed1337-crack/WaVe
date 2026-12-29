import { useRef, type CSSProperties, type JSX } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useLocation, useNavigate } from "react-router-dom";
import { Cover } from "../components/Cover";
import { IconButton } from "../components/IconButton";
import { Marquee } from "../components/Marquee";
import { SourceMark } from "../components/SourceMark";
import { useReducedEffects } from "../effects";
import { Icon } from "../icons/Icon";
import { useTranslation } from "../ports/i18n";
import { MorphPlayIcon } from "../ports/karaoke";
import { useIsTrackLiked, useLikeTrack, useUnlikeTrack } from "../ports/library";
import { playerEngine, usePlayerState, usePlayerStore } from "../ports/player";
import { chosenWave, startWave } from "../ports/recs";
import { noticeText } from "../recs/UndoNotice";
import { useNotInterestedStore } from "../recs/notInterested";
import { activeNav, type NavItem } from "../shell/navigate";
import { useNav } from "../shell/useNav";
import styles from "./BetaDeck.module.css";

const SPRING = { type: "spring", stiffness: 420, damping: 36, mass: 0.9 } as const;
const SWIPE = 64;
const LIFT = 34;

/** The phone's whole bottom in the beta: one pane with the song, the pages and the button that plays. */
export function BetaDeck({ locked }: { locked: boolean }): JSX.Element {
  const { t } = useTranslation();
  const { sections, go } = useNav();
  const navigate = useNavigate();
  const reduced = useReducedEffects();
  const player = usePlayerState();
  const openPlayer = usePlayerStore((state) => state.setFullscreen);
  const notice = useNotInterestedStore((state) => state.notice);
  const { pathname, search } = useLocation();
  const previous = useRef("/");
  const starting = useRef(false);
  const swiped = useRef(false);
  const active = activeNav(pathname);
  const track = locked ? null : player.currentTrack;
  const liked = useIsTrackLiked(track?.id);
  const like = useLikeTrack();
  const unlike = useUnlikeTrack();
  const playing = track !== null && (player.status === "playing" || player.status === "loading");
  const durationMs = player.durationMs > 0 ? player.durationMs : (track?.durationMs ?? 0);
  const played = durationMs > 0 ? Math.min(1, player.positionMs / durationMs) : 0;
  const line = notice ? noticeText(notice, t) : track?.artists;

  const press = async () => {
    if (track) return void playerEngine.togglePlayPause();
    if (locked || starting.current) return;
    starting.current = true;
    try {
      if (!(await startWave(chosenWave()))) void navigate("/");
    } catch {
      void navigate("/");
    } finally {
      starting.current = false;
    }
  };

  const tab = (id: NavItem) => {
    const section = sections.find((entry) => entry.id === id);
    const label = section?.label ?? t("ui.nav.search");
    const href = section?.href ?? "/search";
    return (
      <a
        key={id}
        draggable={false}
        href={`#${href}`}
        data-nav={id}
        aria-current={id === active ? "page" : undefined}
        className={styles.tab}
        onClick={(event) => {
          // a second tap on the search goes back to the page it was opened from
          if (id === "search" && active !== "search") previous.current = pathname + search;
          go(event, id === "search" && active === "search" ? previous.current : href);
        }}
      >
        {id === active ? <motion.i layoutId="beta-deck-lit" className={styles.lit} transition={SPRING} /> : null}
        <Icon name={section?.icon ?? "search"} size={24} />
        <span>{label}</span>
      </a>
    );
  };

  return (
    <div className={styles.deck} data-playing={playing ? "" : undefined} style={{ "--played": played } as CSSProperties}>
      <AnimatePresence initial={false}>
        {track ? (
          <motion.div
            key="song"
            className={styles.song}
            data-island=""
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 58, opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={SPRING}
          >
            <motion.button
              type="button"
              className={styles.words}
              aria-label={t("player.open_player")}
              drag={reduced ? false : true}
              dragDirectionLock
              dragSnapToOrigin
              dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
              dragElastic={{ left: 0.6, right: 0.6, top: 0.5, bottom: 0 }}
              onDragStart={() => {
                swiped.current = true;
              }}
              onDragEnd={(_, { offset }) => {
                window.setTimeout(() => (swiped.current = false), 0);
                if (offset.y < -LIFT && -offset.y > Math.abs(offset.x)) openPlayer(true);
                else if (offset.x < -SWIPE) void playerEngine.skipNext();
                else if (offset.x > SWIPE) void playerEngine.skipPrevious();
              }}
              onClick={() => {
                if (!swiped.current) openPlayer(true);
              }}
            >
              <b>
                <Marquee id={`${track.id}|${track.title}`}>{() => track.title}</Marquee>
              </b>
              <span>
                <Marquee id={`${track.id}|${player.streamSource ?? ""}|${line}`}>
                  {() => (
                    <>
                      {notice ? null : <SourceMark id={track.id} source={player.streamSource ?? undefined} />}
                      {line}
                    </>
                  )}
                </Marquee>
              </span>
            </motion.button>
            <IconButton
              icon={liked ? "liked" : "like"}
              label={t(liked ? "ui.island.unlike" : "ui.island.like")}
              className={styles.button}
              data-like=""
              data-liked={liked ? "" : undefined}
              onClick={() => (liked ? unlike.mutate(track.id) : like.mutate(track))}
            />
            <IconButton icon="next" label={t("ui.island.next")} className={styles.button} onClick={() => void playerEngine.skipNext()} />
          </motion.div>
        ) : null}
      </AnimatePresence>
      <nav className={styles.tabs} aria-label={t("ui.nav.label")}>
        {tab("home")}
        {tab("library")}
        <button
          type="button"
          className={styles.heart}
          aria-label={t(playing ? "ui.island.pause" : "ui.island.play")}
          aria-busy={player.status === "loading" || undefined}
          disabled={locked}
          onClick={() => void press()}
        >
          {track ? <Cover src={track.coverUrl ?? ""} size={62} shape="circle" /> : null}
          <span className={styles.glyph}>
            <MorphPlayIcon playing={playing} size={26} />
          </span>
        </button>
        {tab("search")}
        {tab("stats")}
      </nav>
    </div>
  );
}
