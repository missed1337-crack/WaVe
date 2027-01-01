import { useRef, type JSX } from "react";
import { SourceMark } from "../components/SourceMark";
import { Cover } from "../components/Cover";
import { Marquee } from "../components/Marquee";
import { IconButton } from "../components/IconButton";
import { useTranslation } from "../ports/i18n";
import { MorphPlayIcon } from "../ports/karaoke";
import { useIsTrackLiked, useLikeTrack, useUnlikeTrack } from "../ports/library";
import { playerEngine, usePlayerState } from "../ports/player";
import { noticeText } from "../recs/UndoNotice";
import { useShellStore } from "../shell/shellStore";
import { useNotInterestedStore } from "../recs/notInterested";
import { Dots } from "../now/Dots";
import { useMiniSwipe } from "./miniSwipe";
import styles from "./MiniPlayer.module.css";

/** What plays now, above the tabs. The rest of the player's controls live in the full player it opens. */
export function MiniPlayer(): JSX.Element | null {
  const { t } = useTranslation();
  const player = usePlayerState();
  const open = useShellStore((state) => state.setNowOpen);
  const notice = useNotInterestedStore((state) => state.notice);
  const track = player.currentTrack;
  const liked = useIsTrackLiked(track?.id);
  const like = useLikeTrack();
  const unlike = useUnlikeTrack();
  const box = useRef<HTMLDivElement>(null);
  const song = useRef<HTMLSpanElement>(null);
  useMiniSwipe({
    there: track !== null,
    box,
    song,
    onNext: () => void playerEngine.skipNext(),
    onPrevious: () => void playerEngine.skipPrevious(),
    onOpen: () => open(true),
  });
  if (!track) return null;
  const playing = player.status === "playing" || player.status === "loading";
  const durationMs = player.durationMs > 0 ? player.durationMs : (track.durationMs ?? 0);
  const share = durationMs > 0 ? Math.min(1, player.positionMs / durationMs) : 0;
  const line = notice ? noticeText(notice, t) : track.artists;
  return (
    <div ref={box} className={styles.mini} data-zone="player" data-island="">
      <button type="button" className={styles.open} aria-label={t("player.open_player")} onClick={() => open(true)}>
        <span ref={song} key={track.id} className={styles.song}>
          <Cover src={track.coverUrl ?? ""} size={54} radius={24} />
          <span className={styles.words}>
            <span className={styles.title}>
              <Marquee id={`${track.id}|${track.title}`}>{() => track.title}</Marquee>
            </span>
            <span className={styles.line}>
              <Marquee id={`${track.id}|${player.streamSource ?? ""}|${line}`}>
                {() => (
                  <>
                    {!notice && <SourceMark id={track.id} source={player.streamSource} />}
                    {line}
                  </>
                )}
              </Marquee>
            </span>
          </span>
        </span>
      </button>
      <IconButton
        icon={liked ? "liked" : "like"}
        label={t(liked ? "ui.island.unlike" : "ui.island.like")}
        className={styles.button}
        data-liked={liked ? "" : undefined}
        onClick={() => (liked ? unlike.mutate(track.id) : like.mutate(track))}
      />
      <button
        type="button"
        className={styles.play}
        data-playing={playing ? "" : undefined}
        aria-label={t(playing ? "ui.island.pause" : "ui.island.play")}
        aria-busy={player.status === "loading" || undefined}
        onClick={() => void playerEngine.togglePlayPause()}
      >
        <MorphPlayIcon playing={playing} size={20} />
      </button>
      <IconButton icon="next" label={t("ui.island.next")} className={styles.button} onClick={() => void playerEngine.skipNext()} />
      <span className={styles.water} aria-hidden="true">
        <span className={styles.fill} style={{ width: `${share * 100}%` }} />
        <Dots share={share} cell={6} className={styles.dots} />
      </span>
    </div>
  );
}
