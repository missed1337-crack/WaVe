import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type JSX, type RefObject } from "react";
import { IconButton } from "../components/IconButton";
import { Marquee } from "../components/Marquee";
import { MorphPlayIcon } from "../components/MorphPlayIcon";
import { reducedEffectsNow } from "../effects";
import { CoverBack } from "../phone/CoverBack";
import { PlayerTools } from "../phone/PlayerTools";
import { usePlayerLook } from "../phone/playerLook";
import { abovePlayer } from "../phone/sceneFrame";
import { SceneSheet } from "../phone/SceneSheet";
import { useSwipeDown } from "../phone/swipeDown";
import { useCoverLight, useCoverSrc } from "../ports/covers";
import { useTranslation } from "../ports/i18n";
import { useIsTrackLiked, useLikeTrack, useUnlikeTrack } from "../ports/library";
import { useLyrics, type Line } from "../ports/lyrics";
import { isRadioContext, nextRepeatMode, playerEngine, usePlayerState, usePlaying, type Track } from "../ports/player";
import { useLook } from "../ports/theme";
import { templateFor } from "../ports/visual";
import { useAutoWordTiming } from "../ports/wordTiming";
import { songMenuNotInterested } from "../recs/notInterested";
import { ArtistLinks } from "../shell/ArtistLinks";
import { Scrubber } from "../shell/island/Scrubber";
import { SwarmAnchor } from "../swarm/SwarmAnchor";
import { blowSwarm, useSwarm } from "../swarm/swarmStore";
import { Stage } from "../visual/Stage";
import { setVisualSettings, useVisualSettings } from "../visual/settings";
import { setStudioOpen, useStudioOpen } from "../visual/studioOpen";
import { useBreath } from "./breath";
import { NowWords, WordsButton } from "./NowWords";
import styles from "./Now.module.css";

const NO_LINES: Line[] = [];
/** About the width of the cover on a phone: the swarm counts its rounding as a share. */
const COVER_PX = 346;
const TAP_MS = 320;
const TAP_PX = 10;
const FLIGHT_MS = 640;

/** The large cover. A tap plays and pauses; small beside the name it brings itself back. */
function PhoneCover({ track, aside, box, onBack }: { track: Track; aside: boolean; box: RefObject<HTMLDivElement | null>; onBack(): void }): JSX.Element {
  const alive = useSwarm((state) => state.alive);
  const settled = useSwarm((state) => state.settled);
  const { layout, corner } = usePlayerLook();
  const playing = usePlaying();
  const [held, setHeld] = useState(false);
  const picture = useRef<HTMLImageElement>(null);
  const mark = useRef<HTMLSpanElement>(null);
  const press = useRef({ at: 0, x: 0, y: 0 });
  const src = useCoverSrc(track.coverUrl, 560);
  const grains = layout === "card" && !aside && track.coverUrl !== undefined && track.coverUrl !== "";
  useBreath(picture, grains);
  return (
    <div
      ref={box}
      className={styles.cover}
      data-layout={layout}
      data-playing={playing ? "" : undefined}
      aria-hidden="true"
      onPointerDown={(event) => {
        press.current = { at: event.timeStamp, x: event.clientX, y: event.clientY };
        setHeld(true);
      }}
      onPointerUp={() => setHeld(false)}
      onPointerCancel={() => setHeld(false)}
      onPointerLeave={() => setHeld(false)}
      onClick={(event) => {
        const { at, x, y } = press.current;
        if (event.timeStamp - at > TAP_MS || Math.hypot(event.clientX - x, event.clientY - y) > TAP_PX) return;
        if (aside) return onBack();
        void playerEngine.togglePlayPause();
        mark.current?.animate({ opacity: [1, 1, 0], scale: [0.7, 1, 1.15], offset: [0, 0.5, 1] }, { duration: 620, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" });
      }}
    >
      {grains ? (
        <SwarmAnchor rank={2} shape={{ kind: "cover", src: track.coverUrl ?? "", round: Math.round((corner / COVER_PX) * 100) / 100, relief: 60 }} className={styles.place} />
      ) : null}
      <img ref={picture} src={src} alt="" draggable={false} data-shown={!alive || !grains || (settled === track.coverUrl && !held) ? "" : undefined} />
      <span ref={mark} className={styles.mark}>
        <MorphPlayIcon playing={playing} size={64} />
      </span>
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

function Controls({ track, words, onWords }: { track: Track; words: boolean; onWords(): void }): JSX.Element {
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
      <PlayerTools track={track} lyrics={words} onLyrics={onWords} />
    </div>
  );
}

/** How the user wants the player to look (settings), as values for its styles. */
function useLookStyle(track: Track): CSSProperties {
  const look = usePlayerLook();
  const light = useCoverLight(look.play === "cover" ? track.coverUrl : undefined);
  return {
    "--look-blur": `${look.blur}px`,
    "--look-dim": `${look.dim}%`,
    "--look-corner": `${look.corner}px`,
    ...(look.play === "cover" ? { "--look-play": `color-mix(in oklab, ${light.color2} 55%, #fff)`, "--look-play-ink": "#0b0b0d" } : {}),
    ...(look.play === "accent" ? { "--look-play": "var(--btn-primary-bg)", "--look-play-ink": "var(--btn-primary-text)" } : {}),
  } as CSSProperties;
}

/** The player of the phone: the cover, its words or a scene, and under them everything a thumb needs. */
export function NowPhone({ track, onClose }: { track: Track; onClose(): void }): JSX.Element {
  const { t } = useTranslation();
  const panel = useRef<HTMLElement>(null);
  const cover = useRef<HTMLDivElement>(null);
  const look = usePlayerLook();
  const visual = useVisualSettings();
  const lightLook = useLook().mode === "light";
  const [words, setWords] = useState(false);
  const lines = useLyrics((state) => state.lines);
  const ready = useLyrics((state) => state.status === "ready" && state.trackId === track.id);
  const lineOnly = useLyrics((state) => state.synced && !state.wordTimed);
  useAutoWordTiming(ready ? track.id : null, lineOnly);

  const staged = visual.enabled && visual.stage;
  const tuning = useStudioOpen() && staged;
  const timedWords = lines.some((line) => line.words?.length);
  const scene = useMemo(
    () => abovePlayer(templateFor(visual.template, track.id, timedWords, visual.scene, lightLook)),
    [visual.template, track.id, timedWords, visual.scene, lightLook],
  );
  // the scene draws timed words itself, so the plain ones step aside and come back after it
  const before = useRef(false);
  const showScene = (on: boolean) => {
    setVisualSettings({ stage: on });
    if (on) before.current = words;
    setWords(on ? words && lines.length === 0 : words || before.current);
  };

  useSwipeDown({ panel, enabled: !tuning, onClose });
  useEffect(() => {
    if (!staged) return;
    useSwarm.setState({ covered: true });
    return () => useSwarm.setState({ covered: false });
  }, [staged]);

  const behind = look.layout === "backdrop" && !staged;
  const aside = words && !staged && !behind;
  // the cover does not jump between its two places, it flies
  const from = useRef<DOMRect | null>(null);
  const turn = () => {
    from.current = cover.current?.getBoundingClientRect() ?? null;
    setWords(!words);
  };
  useLayoutEffect(() => {
    const start = from.current;
    from.current = null;
    const end = cover.current?.getBoundingClientRect();
    if (!start || !end || !end.width || !start.width || reducedEffectsNow()) return;
    const scale = start.width / end.width;
    cover.current?.animate(
      [
        { transformOrigin: "0 0", transform: `translate(${start.left - end.left}px, ${start.top - end.top}px) scale(${scale})` },
        { transformOrigin: "0 0", transform: "none" },
      ],
      { duration: FLIGHT_MS, easing: "cubic-bezier(0.3, 1.2, 0.4, 1)" },
    );
  }, [words]);

  return (
    <section
      ref={panel}
      className={styles.now}
      style={useLookStyle(track)}
      aria-label={t("ui.now.title")}
      data-now-page=""
      data-words={words ? "" : undefined}
      data-aside={aside ? "" : undefined}
      data-stage={staged ? "" : undefined}
      data-behind={behind ? "" : undefined}
      data-tuning={tuning ? "" : undefined}
      data-centred={look.centred && !aside ? "" : undefined}
    >
      {staged ? (
        <>
          <Stage className={styles.stage} template={scene} aspect="tall" coverUrl={track.coverUrl ?? ""} lines={words ? NO_LINES : lines} media={visual.media} />
          <span className={styles.stageDim} />
        </>
      ) : null}
      {behind ? (
        <div className={styles.back}>
          <CoverBack src={track.coverUrl ?? ""} />
        </div>
      ) : null}
      {words || staged || look.layout !== "card" ? <SwarmAnchor rank={3} shape={{ kind: "scene", scene: "dust" }} className={styles.air} /> : null}
      <header className={styles.head}>
        <IconButton icon="chevron-down" label={t("ui.now.close")} className={styles.round} onClick={onClose} />
        <span className={styles.headEnd}>
          {ready && (words || staged) ? <WordsButton track={track} scene={staged && !words} className={styles.round} /> : null}
          {staged ? <IconButton icon="edit" label={t("visual.editor.edit")} className={styles.round} onClick={() => setStudioOpen(true)} /> : null}
          {visual.enabled ? (
            <IconButton
              icon={staged ? "cassette-filled" : "cassette"}
              active={staged}
              label={t(staged ? "ui.karaoke.stage_off" : "ui.karaoke.stage_on")}
              className={styles.round}
              onClick={() => showScene(!staged)}
            />
          ) : null}
          <IconButton icon="dislike" label={t("ui.recs.dislike")} className={styles.round} onClick={() => songMenuNotInterested?.(track, "exact")} />
        </span>
      </header>
      {words ? (
        <div className={styles.words} data-own-drag="">
          <NowWords track={track} />
        </div>
      ) : null}
      <PhoneCover track={track} aside={aside} box={cover} onBack={turn} />
      <div className={styles.about} key={track.id}>
        <div className={styles.names}>
          <h1 className={styles.title}>
            <Marquee id={track.id}>{() => track.title}</Marquee>
          </h1>
          <p className={styles.artist}>
            <ArtistLinks track={track} />
          </p>
        </div>
        <Like track={track} />
      </div>
      <Controls track={track} words={words} onWords={turn} />
      {tuning ? <SceneSheet /> : null}
    </section>
  );
}
