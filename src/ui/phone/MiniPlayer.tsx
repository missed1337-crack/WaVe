import type { CSSProperties, JSX } from "react";
import { SourceMark } from "../components/SourceMark";
import { Cover } from "../components/Cover";
import { Marquee } from "../components/Marquee";
import { IconButton } from "../components/IconButton";
import { useTranslation } from "../ports/i18n";
import { MorphPlayIcon } from "../ports/karaoke";
import { useIsTrackLiked, useLikeTrack, useUnlikeTrack } from "../ports/library";
import { playerEngine, usePlayerState, usePlayerStore } from "../ports/player";
import { noticeText } from "../recs/UndoNotice";
import { useNotInterestedStore } from "../recs/notInterested";
import { useMiniSwipe } from "../pure/miniSwipe";
import { usePure } from "../shell/interfaceMode";
import styles from "./phone.module.css";

/** What plays now, above the tabs. The rest of the player's controls live in the full player it opens. */
export function MiniPlayer(): JSX.Element | null {
  const { t } = useTranslation();
  const player = usePlayerState();
  const open = usePlayerStore((state) => state.setFullscreen);
  const notice = useNotInterestedStore((state) => state.notice);
  const pure = usePure();
  const swipe = useMiniSwipe(pure, () => open(true));
  const track = player.currentTrack;
  const liked = useIsTrackLiked(track?.id);
  const like = useLikeTrack();
  const unlike = useUnlikeTrack();
  if (!track) return null;
  const playing = player.status === "playing" || player.status === "loading";
  const durationMs = player.durationMs > 0 ? player.durationMs : (track.durationMs ?? 0);
  const line = notice ? noticeText(notice, t) : track.artists;
  return (
    <div className={styles.mini} {...swipe} data-zone="player" data-island="" style={{ "--played": durationMs > 0 ? Math.min(1, player.positionMs / durationMs) : 0 } as CSSProperties}>
      <button type="button" data-mini-open="" className={styles.miniOpen} aria-label={t("player.open_player")} onClick={() => open(true)}>
        <Cover src={track.coverUrl ?? ""} size={pure ? 44 : 56} radius={pure ? 10 : 16} />
        <span className={styles.miniText}>
          <span className={styles.miniTitle}><Marquee id={`${track.id}|${track.title}`}>{() => track.title}</Marquee></span>
          <span className={styles.miniLine}>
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
      </button>
      <IconButton
        icon={liked ? "liked" : "like"}
        label={t(liked ? "ui.island.unlike" : "ui.island.like")}
        className={styles.miniButton}
        data-like=""
        data-liked={liked ? "" : undefined}
        onClick={() => (liked ? unlike.mutate(track.id) : like.mutate(track))}
      />
      <button
        type="button"
        className={styles.miniPlay}
        data-playing={playing ? "" : undefined}
        aria-label={t(playing ? "ui.island.pause" : "ui.island.play")}
        aria-busy={player.status === "loading" || undefined}
        onClick={() => void playerEngine.togglePlayPause()}
      >
        <MorphPlayIcon playing={playing} size={20} />
      </button>
      <IconButton icon="next" label={t("ui.island.next")} className={styles.miniButton} data-next="" onClick={() => void playerEngine.skipNext()} />
      <span className={styles.miniProgress} aria-hidden="true" />
    </div>
  );
}
