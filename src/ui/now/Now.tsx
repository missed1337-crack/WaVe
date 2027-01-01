import { useEffect, useRef, useState, type CSSProperties, type JSX } from "react";
import { IconButton } from "../components/IconButton";
import { Marquee } from "../components/Marquee";
import { MorphPlayIcon } from "../components/MorphPlayIcon";
import { useReducedEffects } from "../effects";
import { Icon } from "../icons/Icon";
import { PlayerTools } from "../phone/PlayerTools";
import { useSwipeDown } from "../phone/swipeDown";
import { useCoverSrc } from "../ports/covers";
import { useTranslation } from "../ports/i18n";
import { useIsTrackLiked, useLikeTrack, useUnlikeTrack } from "../ports/library";
import { lyricsCommands } from "../ports/lyrics";
import { phone } from "../ports/platform";
import { isRadioContext, nextRepeatMode, playerEngine, usePlayerState, usePlayerStore, usePlaying, type Track } from "../ports/player";
import { subscribeSpectrum } from "../ports/sound";
import { isWindowVisible } from "../ports/window";
import { createPulse } from "../screens/home/wave/pulse";
import { ArtistLinks } from "../shell/ArtistLinks";
import { Scrubber } from "../shell/island/Scrubber";
import { SwarmAnchor } from "../swarm/SwarmAnchor";
import { blowSwarm, useSwarm } from "../swarm/swarmStore";
import { NowLines } from "./NowLines";
import { UpNext } from "./UpNext";
import { widestWord } from "./wordWidth";
import styles from "./Now.module.css";

/** Closed cells of the mask over the cover: with this radius the dots touch and the picture is whole. */
const WHOLE_PX = 7;
/** How far a drum opens it again. */
const OPEN_PX = 2.7;

/** With every drum the picture falls into dots for a moment, and what lies under it, the swarm, shows through. */
function useBreath(picture: React.RefObject<HTMLElement | null>): void {
  const playing = usePlaying();
  const calm = useReducedEffects();
  useEffect(() => {
    if (!playing || calm) return;
    const pulse = createPulse();
    const stop = subscribeSpectrum(({ bands, wave, sampleRate }) => pulse.hear(bands, wave, sampleRate));
    let last = 0;
    let drawn = WHOLE_PX;
    let handle = requestAnimationFrame(function step(at) {
      handle = requestAnimationFrame(step);
      if (!isWindowVisible()) return;
      pulse.step(Math.min(0.05, last ? (at - last) / 1000 : 0.016));
      last = at;
      const next = WHOLE_PX - pulse.now.kick * OPEN_PX;
      if (Math.abs(next - drawn) < 0.05) return;
      drawn = next;
      picture.current?.style.setProperty("--beat-dot", `${next.toFixed(2)}px`);
    });
    return () => {
      cancelAnimationFrame(handle);
      stop();
      picture.current?.style.removeProperty("--beat-dot");
    };
  }, [picture, playing, calm]);
}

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
      data-own-drag=""
      onPointerDown={() => setHeld(true)}
      onPointerUp={() => setHeld(false)}
      onPointerCancel={() => setHeld(false)}
      onPointerEnter={(event) => event.pointerType === "mouse" && setHeld(true)}
      onPointerLeave={() => setHeld(false)}
    >
      {track.coverUrl ? (
        <SwarmAnchor rank={2} shape={{ kind: "cover", src: track.coverUrl, round: 0.07, relief: phone ? 60 : 110 }} className={styles.place} />
      ) : null}
      <img ref={picture} src={src} alt="" draggable={false} data-shown={!alive || (settled === track.coverUrl && !held) ? "" : undefined} />
    </div>
  );
}

function Like({ track }: { track: Track }): JSX.Element {
  const { t } = useTranslation();
  const liked = useIsTrackLiked(track.id);
  const like = useLikeTrack();
  const unlike = useUnlikeTrack();
  return (
    <IconButton
      icon={liked ? "liked" : "like"}
      label={t(liked ? "ui.island.unlike" : "ui.island.like")}
      className={styles.like}
      data-liked={liked ? "" : undefined}
      onClick={(event) => {
        if (liked) return unlike.mutate(track.id);
        blowSwarm({ x: event.clientX, y: event.clientY, force: 1.3 });
        like.mutate(track);
      }}
    />
  );
}

function PhoneControls({ track, onLyrics }: { track: Track; onLyrics(): void }): JSX.Element {
  const { t } = useTranslation();
  const player = usePlayerState();
  const playing = player.status === "playing" || player.status === "loading";
  const durationMs = player.durationMs > 0 ? player.durationMs : (track.durationMs ?? 0);
  return (
    <div className={styles.controls}>
      <Scrubber shape="line" positionMs={player.positionMs} durationMs={durationMs} tint="var(--song, var(--n-ink))" />
      <div className={styles.transport}>
        <IconButton
          icon="shuffle"
          active={player.shuffle}
          label={t(player.shuffle ? "player.shuffle_on" : "player.shuffle_off")}
          onClick={() => playerEngine.setShuffle(!player.shuffle)}
        />
        <IconButton icon="previous" label={t("ui.island.previous")} className={styles.skip} onClick={() => void playerEngine.skipPrevious()} />
        <button
          type="button"
          className={styles.play}
          aria-label={t(playing ? "ui.island.pause" : "ui.island.play")}
          data-playing={playing ? "" : undefined}
          aria-busy={player.status === "loading" || undefined}
          onClick={() => void playerEngine.togglePlayPause()}
        >
          <MorphPlayIcon playing={playing} size={32} />
        </button>
        <IconButton icon="next" label={t("ui.island.next")} className={styles.skip} onClick={() => void playerEngine.skipNext()} />
        <IconButton
          icon={player.repeat === "one" ? "repeat-one" : "repeat"}
          active={player.repeat !== "off"}
          label={t(`player.repeat_${player.repeat}`)}
          onClick={() => playerEngine.setRepeat(nextRepeatMode(player.repeat, isRadioContext(player.playbackContext)))}
        />
      </div>
      <PlayerTools track={track} tiles lyrics={false} onLyrics={onLyrics} />
    </div>
  );
}

/** What plays now, as a page of its own: the swarm under the app lies down into the cover of the song. */
export function Now({ onClose }: { onClose(): void }): JSX.Element | null {
  const { t } = useTranslation();
  const track = usePlayerStore((state) => state.currentTrack);
  const setFullscreen = usePlayerStore((state) => state.setFullscreen);
  const panel = useRef<HTMLDivElement>(null);
  useSwipeDown({ panel, enabled: phone && track !== null, onClose });
  useEffect(() => {
    if (track) lyricsCommands.follow(track);
  }, [track]);
  if (!track) return null;
  const full = () => setFullscreen(true);
  return (
    <section ref={panel} className={styles.now} aria-label={t("ui.now.title")} data-now-page="">
      <header className={styles.head}>
        <IconButton icon="chevron-down" label={t("ui.now.close")} className={styles.round} onClick={onClose} />
        <button type="button" className={styles.full} onClick={full}>
          <Icon name="now-playing" size={18} />
          {t("ui.now.full")}
        </button>
      </header>
      <NowCover track={track} />
      <div className={styles.about} key={track.id}>
        <div className={styles.names}>
          <h1 className={styles.title} style={{ "--long": Math.min(1, track.title.length / 34), "--word": widestWord(track.title) } as CSSProperties}>
            {phone ? <Marquee id={track.id}>{() => track.title}</Marquee> : track.title}
          </h1>
          <p className={styles.artist}>
            <ArtistLinks track={track} />
          </p>
        </div>
        {phone ? <Like track={track} /> : <NowLines trackId={track.id} otherwise={<UpNext />} />}
      </div>
      {phone ? <PhoneControls track={track} onLyrics={full} /> : null}
    </section>
  );
}
