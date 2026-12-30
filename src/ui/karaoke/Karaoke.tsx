import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type JSX, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { useShallow } from "zustand/react/shallow";
import { Menu } from "../components/Menu";
import { MorphPlayIcon } from "../components/MorphPlayIcon";
import { Icon } from "../icons/Icon";
import type { IconName } from "../icons";
import { acquireEscapeGuard, isEscapeGuarded } from "../ports/escape";
import { useTranslation } from "../ports/i18n";
import { onWeb, phone } from "../ports/platform";
import { CoverBack } from "../phone/CoverBack";
import { usePlayerLook } from "../phone/playerLook";
import { volumeGlyph } from "../shell/island/VolumeLadder";
import { PlayerTools } from "../phone/PlayerTools";
import { abovePlayer } from "../phone/sceneFrame";
import { SceneSheet } from "../phone/SceneSheet";
import { useCoverLight } from "../ports/covers";
import { useIsTrackLiked, useLikeTrack, useUnlikeTrack } from "../ports/library";
import { songMenuNotInterested } from "../recs/notInterested";
import { lyricsCommands, lyricsErrorText, useLyrics, versionLabel, type Line } from "../ports/lyrics";
import { canMinimizeWindow, closeWindow, minimizeWindow, toggleMaximizeWindow, useWindowState } from "../ports/navigation";
import { isRadioContext, nextRepeatMode, playerEngine, toVolumeGain, toVolumeLevel, usePlayerStore } from "../ports/player";
import { Marquee } from "../components/Marquee";
import { ArtistLinks } from "../shell/ArtistLinks";
import { formatTime } from "../shell/island/Scrubber";
import { CoverControl } from "./CoverControl";
import { Backdrop } from "./backdrop/Backdrop";
import { deskFor, layoutFor } from "./layout";
import { LyricsPane } from "./LyricsPane";
import { useRomanization } from "./romanization";
import type { LyricsTrack } from "../ports/lyricsTools";
import { openLyricsTool } from "../screens/lyrics/lyricsTools";
import { hideLyrics, useLyricsHidden } from "./lyricsHidden";
import { HIGHLIGHT_MODES, setHighlightMode, useHighlightMode, type HighlightMode } from "./highlightMode";
import { isRunning, timeWords, useWordTiming } from "../ports/wordTiming";
import { AddLyrics, MadeMark, TimeWords } from "./MadeLyrics";
import { Stage } from "../visual/Stage";
import { CornerHint } from "../visual/choice/CornerHint";
import { exampleScene, LookChoice, type LookView } from "../visual/choice/LookChoice";
import { playDemo, restorePlayback, type Playback } from "../visual/tour/demoSong";
import { SceneTour } from "../visual/tour/SceneTour";
import { chooseScene, setVisualSettings, useVisualSettings } from "../visual/settings";
import { setStudioOpen, useStudioOpen } from "../visual/studioOpen";
import { useLook } from "../ports/theme";
import { templateFor } from "../ports/visual";
import { Cover } from "../components/Cover";
import styles from "./Karaoke.module.css";
import desk from "./Desk.module.css";
import { useControlsMode } from "./controlsMode";
import { useSceneInk } from "./sceneInk";
import { useRest } from "./useRest";

const MODE_TEXT: Record<HighlightMode, { label: string; hint: string }> = {
  line: { label: "ui.karaoke.highlight_line", hint: "ui.karaoke.highlight_line_hint" },
  word: { label: "ui.karaoke.highlight_word", hint: "ui.karaoke.highlight_word_hint" },
  fill: { label: "ui.karaoke.highlight_fill", hint: "ui.karaoke.highlight_fill_hint" },
  step: { label: "ui.karaoke.highlight_step", hint: "ui.karaoke.highlight_step_hint" },
};
const SEEK_STEP_MS = 5_000;
const VOLUME_STEP = 0.05;
const NO_LINES: Line[] = [];
const DEFAULT_VOLUME_LEVEL = 0.7;
const LYRICS = layoutFor(1200).lyrics;
/** The parts a phone and a computer share are laid out by their own styles. */
const skin = phone ? styles : desk;

function dropPointerFocus(event: MouseEvent): void {
  if (event.detail > 0 && document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
}

const windowSize = () => ({ width: window.innerWidth, height: window.innerHeight });

function useWindowSize(): { width: number; height: number } {
  const [size, setSize] = useState(windowSize);
  useEffect(() => {
    const onResize = () => setSize(windowSize());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return size;
}

interface GlyphButtonProps {
  icon: IconName;
  label: string;
  className?: string;
  onClick(): void;
  size?: 18 | 20 | 24;
  on?: boolean;
  tour?: string;
  hint?: string;
}

function GlyphButton({ icon, label, className, onClick, size = 20, on, tour, hint }: GlyphButtonProps): JSX.Element {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      data-on={on ? "" : undefined}
      className={className}
      onClick={onClick}
      data-no-window-drag
      data-tour={tour}
      title={hint}
    >
      <Icon name={icon} size={size} />
    </button>
  );
}

interface BarProps {
  label: string;
  value: number;
  valueNow: number;
  valueMax: number;
  valueText: string;
  className: string;
  onChange(fraction: number, final: boolean): void;
  onStep(direction: 1 | -1): void;
}

function Bar({ label, value, valueNow, valueMax, valueText, className, onChange, onStep }: BarProps): JSX.Element {
  const [drag, setDrag] = useState<number | null>(null);
  const shown = Math.min(1, Math.max(0, drag ?? value));
  const at = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return box.width > 0 ? Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) : 0;
  };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const direction = event.key === "ArrowRight" || event.key === "ArrowUp" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowDown" ? -1 : 0;
    if (direction === 0) return;
    event.preventDefault();
    onStep(direction);
  };
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={valueMax}
      aria-valuenow={valueNow}
      aria-valuetext={valueText}
      className={`${styles.bar} ${className}`}
      style={{ "--fraction": shown } as CSSProperties}
      data-no-window-drag
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture?.(event.pointerId);
        const next = at(event);
        setDrag(next);
        onChange(next, false);
      }}
      onPointerMove={(event) => {
        if (drag === null) return;
        const next = at(event);
        setDrag(next);
        onChange(next, false);
      }}
      onPointerUp={(event) => {
        if (drag === null) return;
        setDrag(null);
        onChange(at(event), true);
      }}
      onPointerCancel={() => setDrag(null)}
      onKeyDown={onKeyDown}
    >
      <span className={styles.track}>
        <span className={styles.fill} />
      </span>
    </div>
  );
}

function VersionButton({ track }: { track: LyricsTrack | null }): JSX.Element | null {
  const { t } = useTranslation();
  const versions = useLyrics((state) => state.versions);
  const active = useLyrics((state) => state.activeVersion);
  const trackId = useLyrics((state) => state.trackId);
  const timing = useWordTiming();
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  if (versions.length === 0 || !track) return null;
  const choices = versions.length < 2 ? [] : versions;
  const improve =
    timing?.enabled &&
    trackId &&
    active === "whisper-base" &&
    versions.find((version) => version.provider === active)?.made === "synced" &&
    !isRunning(timing.job, trackId)
      ? (["separator", { label: t("ui.karaoke.word_timing.improve"), onSelect: () => void timeWords(trackId, true) }] as const)
      : [];
  return (
    <>
      <button
        ref={setAnchor}
        type="button"
        aria-label={t("ui.karaoke.version")}
        aria-haspopup="menu"
        aria-expanded={open}
        className={styles.small}
        onClick={() => setOpen(true)}
        data-no-window-drag
      >
        <Icon name="lyrics" size={18} />
      </button>
      <Menu
        open={open}
        anchor={anchor}
        onClose={() => setOpen(false)}
        className={styles.versionMenu}
        items={[
          ...choices.map((version) => ({
            label: versionLabel(version, t),
            icon: version.provider === active ? ("check" as const) : undefined,
            onSelect: () => lyricsCommands.chooseVersion(version.provider),
          })),
          ...improve,
          "separator" as const,
          { label: t("ui.lyrics.find"), onSelect: () => openLyricsTool(track, "find") },
          { label: t("ui.lyrics.time_words"), onSelect: () => openLyricsTool(track, "time") },
        ].filter((item, at) => at > 0 || item !== "separator")}
      />
    </>
  );
}

interface LyricsPillProps {
  track: LyricsTrack | null;
  mode: HighlightMode;
  stageOn: boolean;
  busy: boolean;
  open: boolean;
}

function LyricsPill({ track, mode, stageOn, busy, open }: LyricsPillProps): JSX.Element {
  const { t } = useTranslation();
  const offsetMs = useLyrics((state) => state.offsetMs);
  const { available, kanaOnly, on, toggle } = useRomanization();
  const synced = useLyrics((state) => state.synced);
  const wordTimed = useLyrics((state) => state.wordTimed);
  const trackId = useLyrics((state) => state.trackId);
  return (
    <div className={phone ? styles.pill : `${styles.pill} ${desk.pill}`} data-open={open ? "" : undefined} data-busy={busy ? "" : undefined} data-no-window-drag>
      <GlyphButton icon="remove" size={18} label={t("ui.karaoke.earlier")} className={styles.small} onClick={() => lyricsCommands.nudgeOffset(-100)} />
      <button type="button" aria-label={t("ui.karaoke.offset")} className={styles.offset} onClick={() => lyricsCommands.clearOffset()}>
        {`${(offsetMs / 1000).toFixed(1)}s`}
      </button>
      <GlyphButton icon="add" size={18} label={t("ui.karaoke.later")} className={styles.small} onClick={() => lyricsCommands.nudgeOffset(100)} />
      <VersionButton track={track} />
      {available ? (
        <button
          type="button"
          aria-label={t(kanaOnly ? "ui.karaoke.romanize_kana" : "ui.karaoke.romanize")}
          title={t(kanaOnly ? "ui.karaoke.romanize_kana" : "ui.karaoke.romanize")}
          aria-pressed={on}
          data-on={on ? "" : undefined}
          className={styles.romaji}
          onClick={toggle}
        >
          Aa
        </button>
      ) : null}
      {wordTimed && !stageOn ? (
        <div role="group" aria-label={t("ui.karaoke.highlight")} className={styles.modes}>
          {HIGHLIGHT_MODES.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={option === mode}
              data-on={option === mode ? "" : undefined}
              title={t(MODE_TEXT[option].hint)}
              className={styles.words}
              onClick={() => setHighlightMode(option)}
            >
              {t(MODE_TEXT[option].label)}
            </button>
          ))}
        </div>
      ) : null}
      {!synced && track ? (
        <button type="button" className={styles.words} onClick={() => openLyricsTool(track, "find")}>
          {t("ui.lyrics.find")}
        </button>
      ) : null}
      <TimeWords trackId={trackId} have={wordTimed ? "words" : synced ? "lines" : "plain"} />
    </div>
  );
}

interface ToolsProps {
  onStage(on: boolean): void;
  track: LyricsTrack | null;
  mode: HighlightMode;
  lyricsReady: boolean;
  sceneOffered: boolean;
  stageOn: boolean;
  hidden: boolean;
}

function Tools({ onStage, track, mode, lyricsReady, sceneOffered, stageOn, hidden }: ToolsProps): JSX.Element {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trackId = useLyrics((state) => state.trackId);
  const busy = isRunning(useWordTiming()?.job, trackId);
  const shown = lyricsReady && (open || busy);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: globalThis.PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!box.current?.contains(target) && !target?.closest("[role='menu']")) setOpen(false);
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("[role='menu']")) return;
      event.preventDefault();
      setOpen(false);
    };
    const release = acquireEscapeGuard();
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey, true);
    return () => {
      release();
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  return (
    <div ref={box} className={skin.tools} data-tools="" data-hold="">
      {phone || !stageOn ? null : (
        <GlyphButton
          icon={hidden ? "lyrics" : "text-hide"}
          label={t(hidden ? "ui.karaoke.text_show" : "ui.karaoke.text_hide")}
          hint={t(hidden ? "ui.karaoke.text_show" : "ui.karaoke.text_hide")}
          className={styles.tool}
          onClick={() => hideLyrics(!hidden)}
        />
      )}
      {lyricsReady ? <LyricsPill track={track} mode={mode} stageOn={stageOn} busy={busy} open={shown} /> : null}
      {lyricsReady ? (
        <button
          type="button"
          aria-label={t("ui.karaoke.lyrics_tools")}
          aria-expanded={shown}
          data-on={shown ? "" : undefined}
          className={styles.tool}
          onClick={() => setOpen(!open)}
        >
          <Icon name="lyrics" size={20} />
        </button>
      ) : null}
      {sceneOffered && stageOn ? (
        <GlyphButton icon="edit" label={t("visual.editor.edit")} className={styles.tool} onClick={() => setStudioOpen(true)} tour="scene-edit" />
      ) : null}
      {phone && sceneOffered ? (
        <GlyphButton
          icon={stageOn ? "cassette-filled" : "cassette"}
          label={t(stageOn ? "ui.karaoke.stage_off" : "ui.karaoke.stage_on")}
          className={styles.tool}
          on={stageOn}
          onClick={() => onStage(!stageOn)}
          tour="look-switch"
        />
      ) : null}
    </div>
  );
}

interface LooksProps {
  scene: boolean;
  hidden: boolean;
  sceneOffered: boolean;
  onStage(on: boolean): void;
}

/** The cover alone, the cover with the words, or the scene. */
function Looks({ scene, hidden, sceneOffered, onStage }: LooksProps): JSX.Element {
  const { t } = useTranslation();
  const now = scene ? "scene" : hidden ? "cover" : "text";
  const show = (look: "cover" | "text" | "scene") => {
    if (look !== "scene") hideLyrics(look === "cover");
    if ((look === "scene") !== scene) onStage(look === "scene");
  };
  return (
    <div role="radiogroup" aria-label={t("ui.karaoke.look")} className={`${desk.pane} ${desk.looks}`} data-pane-rim="" data-hold="" data-no-window-drag data-tour="look-switch">
      {(["cover", "text", "scene"] as const).map((look) =>
        look === "scene" && !sceneOffered ? null : (
          <button key={look} type="button" role="radio" aria-checked={look === now} className={desk.look} onClick={() => show(look)}>
            {t(`ui.karaoke.look_${look}`)}
          </button>
        ),
      )}
    </div>
  );
}

function LyricsColumn({ track, mode, fontSize }: { track: LyricsTrack | null; mode: HighlightMode; fontSize: number }): JSX.Element | null {
  const { t } = useTranslation();
  const layout = useMemo(() => ({ ...LYRICS, fontSize }), [fontSize]);
  const trackId = track?.id ?? null;
  const status = useLyrics((state) => (state.trackId === trackId ? state.status : "loading"));
  if (status === "ready") {
    return (
      <div className={skin.lines}>
        <LyricsPane onSeek={(ms) => void playerEngine.seek(ms)} layout={layout} mode={mode} />
      </div>
    );
  }
  if (status === "none" && track) return <AddLyrics track={track} />;
  const text = status === "none" ? t("ui.karaoke.no_lyrics") : status === "instrumental" ? t("ui.karaoke.instrumental") : lyricsErrorText({ status }, t);
  if (!text) return null;
  return (
    <div className={styles.quiet}>
      <p>{text}</p>
    </div>
  );
}

function StageLyricsHelp({ track }: { track: LyricsTrack | null }): JSX.Element | null {
  const { t } = useTranslation();
  const status = useLyrics((state) => (state.trackId === track?.id ? state.status : "loading"));
  if (status !== "none" || !track) return null;
  return (
    <>
      <p role="status" className={styles.noLyrics}>
        {t("visual.stage.no_lyrics")}
      </p>
      <div className={styles.stageLayer} data-stage-reveal="">
        <AddLyrics track={track} />
      </div>
    </>
  );
}

function Timeline({ fallbackMs }: { fallbackMs: number }): JSX.Element {
  const { t } = useTranslation();
  const playerDurationMs = usePlayerStore((state) => state.durationMs);
  const playerPositionMs = usePlayerStore((state) => state.positionMs);
  const durationMs = playerDurationMs > 0 ? playerDurationMs : fallbackMs;
  const positionMs = Math.min(playerPositionMs, durationMs);
  const bar = (
      <Bar
        label={t("ui.karaoke.seek")}
        className={skin.seek}
        value={durationMs > 0 ? positionMs / durationMs : 0}
        valueNow={Math.round(positionMs / 1000)}
        valueMax={Math.round(durationMs / 1000)}
        valueText={`${formatTime(positionMs)} / ${formatTime(durationMs)}`}
        onChange={(fraction, final) => {
          if (final && durationMs > 0) void playerEngine.seek(Math.round(fraction * durationMs));
        }}
        onStep={(direction) => {
          if (durationMs > 0) void playerEngine.seek(Math.min(durationMs, Math.max(0, positionMs + direction * SEEK_STEP_MS)));
        }}
      />
  );
  if (!phone) {
    return (
      <div className={desk.line}>
        <span>{formatTime(positionMs)}</span>
        {bar}
        <span>{formatTime(durationMs)}</span>
      </div>
    );
  }
  return (
    <>
      {bar}
      <div className={styles.times}>
        <span>{formatTime(positionMs)}</span>
        <span>{formatTime(durationMs)}</span>
      </div>
    </>
  );
}

export function Karaoke({ onClose }: { onClose(): void }): JSX.Element {
  const { t } = useTranslation();
  // everything but the position: the timeline re-renders on its own as the song plays
  const player = usePlayerStore(
    useShallow((state) => ({
      currentTrack: state.currentTrack,
      status: state.status,
      volume: state.volume,
      shuffle: state.shuffle,
      repeat: state.repeat,
      playbackContext: state.playbackContext,
    })),
  );
  const track = player.currentTrack;
  const size = useWindowSize();
  const liked = useIsTrackLiked(track?.id);
  const like = useLikeTrack();
  const unlike = useUnlikeTrack();
  const { isFullScreen, isMaximized } = useWindowState();
  const lyricsReady = useLyrics((state) => state.status === "ready" && state.trackId === (track?.id ?? null));
  const wordTimed = useLyrics((state) => state.wordTimed);
  const chosenMode = useHighlightMode();
  const mode = wordTimed ? chosenMode : "line";
  const restoreLevel = useRef(DEFAULT_VOLUME_LEVEL);

  // the engine drops a repeat for the same track
  useEffect(() => {
    if (track) lyricsCommands.follow(track);
  }, [track]);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      // the app's shortcut layer closes the view first and marks the key handled
      const typing = event.target instanceof HTMLElement && event.target.closest("input, textarea, [contenteditable]");
      if (event.defaultPrevented || typing || isEscapeGuarded()) return;
      if (event.key === "Escape" || event.key === "f" || event.key === "F") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const playing = player.status === "playing" || player.status === "loading";
  const stored = useVisualSettings();
  // the choice between the two looks is a walk through a wide window; a phone starts with the plain player
  const visual = phone ? { ...stored, chosen: true } : stored;
  const [reading, setReading] = useState(false);
  const editing = useStudioOpen();
  // on a phone the scene is tuned over itself; the desktop studio covers it with its own preview
  const covered = editing && !phone;
  const lines = useLyrics((state) => state.lines);
  const timedWords = lines.some((line) => line.words?.length);
  const hidden = useLyricsHidden() && !phone && visual.chosen;
  const { mode: lookMode, black } = useLook();
  const lightLook = lookMode === "light";
  const scene = useMemo(() => {
    const template = templateFor(visual.template, track?.id ?? "", timedWords, visual.scene, lightLook);
    return phone ? abovePlayer(template) : template;
  }, [visual.template, track?.id, timedWords, visual.scene, lightLook]);
  const level = toVolumeLevel(player.volume ?? 1);
  const setLevel = (next: number) => {
    const clamped = Math.min(1, Math.max(0, next));
    if (clamped > 0) restoreLevel.current = clamped;
    playerEngine.setVolume(toVolumeGain(clamped));
  };

  const look = usePlayerLook();
  const coverLight = useCoverLight(phone && look.play === "cover" ? track?.coverUrl : undefined);
  const phoneLook = phone && {
    "--look-blur": `${look.blur}px`,
    "--look-dim": `${look.dim}%`,
    "--look-corner": `${look.corner}px`,
    ...(look.play === "cover" ? { "--look-play": `color-mix(in oklab, ${coverLight.color2} 55%, #fff)` } : {}),
    ...(look.play === "accent" ? { "--look-play": "var(--btn-primary-bg)", "--look-play-ink": "var(--btn-primary-text)" } : {}),
  };

  const maximized = isMaximized || isFullScreen;
  const stageOn = visual.chosen && visual.enabled && visual.stage;
  const alone = hidden && !stageOn;
  const place = deskFor(size.width, size.height, alone);
  const vars = {
    ...phoneLook,
    "--d-side": `${place.side}px`,
    "--d-cover": `${place.cover}px`,
    "--k-lyrics": `${place.lyrics}px`,
    "--k-lines": `${place.lines}px`,
  } as CSSProperties;
  const [lightScene, setLightScene] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const columnRef = useRef<HTMLElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const onLuma = useSceneInk(rootRef, columnRef, headerRef, stageOn && !covered, `${track?.id ?? ""}:${liked}`);
  const readBefore = useRef(false);
  const showStage = (on: boolean) => {
    setVisualSettings({ stage: on });
    if (!phone) return;
    // the scene draws timed lyrics itself, so the plain ones step aside and come back after it
    if (on) readBefore.current = reading;
    setReading(on ? reading && lines.length === 0 : reading || readBefore.current);
  };
  const [hint, setHint] = useState(false);
  const beforeDemo = useRef<Playback | null | undefined>(undefined);
  const choose = useCallback(
    (view: LookView) => {
      setVisualSettings({ enabled: true, stage: view === "scene", chosen: true });
      if (view === "karaoke") return setHint(true);
      chooseScene(exampleScene(lightLook));
      beforeDemo.current = playDemo();
    },
    [lightLook],
  );
  const finishTour = useCallback(() => {
    setVisualSettings({ toured: true });
    if (beforeDemo.current !== undefined) restorePlayback(beforeDemo.current);
    beforeDemo.current = undefined;
  }, []);
  useEffect(
    () => () => {
      if (beforeDemo.current !== undefined) restorePlayback(beforeDemo.current);
    },
    [],
  );
  const always = useControlsMode() === "always";
  const touring = stageOn && !visual.toured && !phone;
  useRest(rootRef, phone || always || !playing || !visual.chosen || hint || touring || editing);
  const hideHint = useCallback(() => setHint(false), []);

  const opinion = track ? (
    <div className={skin.opinion} data-hold="">
      <GlyphButton
        icon="dislike"
        label={t("ui.recs.dislike")}
        hint={t("ui.recs.dislike_hint")}
        className={skin.like}
        onClick={() => songMenuNotInterested?.(track, "exact")}
      />
      <GlyphButton
        icon={liked ? "liked" : "like"}
        label={t(liked ? "ui.karaoke.unlike" : "ui.karaoke.like")}
        className={skin.like}
        onClick={() => (liked ? unlike.mutate(track.id) : like.mutate(track))}
      />
    </div>
  ) : null;

  const transport = (
    <div className={skin.transport} data-hold="">
      <GlyphButton
        icon="shuffle"
        size={18}
        label={t(player.shuffle ? "ui.karaoke.shuffle_on" : "ui.karaoke.shuffle_off")}
        className={`${skin.side} ${skin.mode}`}
        on={player.shuffle}
        onClick={() => playerEngine.setShuffle(!player.shuffle)}
      />
      <GlyphButton icon="previous" label={t("ui.karaoke.previous")} className={skin.side} onClick={() => void playerEngine.skipPrevious()} />
      <button
        type="button"
        className={skin.play}
        data-playing={playing ? "" : undefined}
        aria-label={t(playing ? "ui.karaoke.pause" : "ui.karaoke.play")}
        onClick={() => void playerEngine.togglePlayPause()}
      >
        <MorphPlayIcon playing={playing} size={phone ? 38 : 32} />
      </button>
      <GlyphButton icon="next" label={t("ui.karaoke.next")} className={skin.side} onClick={() => void playerEngine.skipNext()} />
      <GlyphButton
        icon={player.repeat === "one" ? "repeat-one" : "repeat"}
        size={18}
        label={t(`ui.karaoke.repeat_${player.repeat}`)}
        className={`${skin.side} ${skin.mode}`}
        on={player.repeat !== "off"}
        onClick={() => playerEngine.setRepeat(nextRepeatMode(player.repeat, isRadioContext(player.playbackContext)))}
      />
    </div>
  );

  const title = <Marquee id={`${track?.id}|${track?.title}`}>{() => track?.title ?? ""}</Marquee>;
  const artist = (
    <Marquee id={`${track?.id}|${track?.artists}`}>
      {(copy) => (
        <>
          {phone && <Icon name="track" size={18} />}
          {track ? <ArtistLinks track={track} focusable={!copy} /> : null}
        </>
      )}
    </Marquee>
  );
  const timeline = <Timeline fallbackMs={track?.durationMs ?? 0} />;
  const tools = visual.chosen ? <Tools onStage={showStage} track={track} mode={mode} lyricsReady={lyricsReady && !hidden} hidden={hidden} sceneOffered={visual.enabled} stageOn={stageOn} /> : null;

  return (
    <div
      ref={rootRef}
      className={styles.root}
      style={vars}
      data-theme="dark"
      data-scene-tone={stageOn && lightScene && !phone ? "light" : undefined}
      data-choosing={visual.chosen ? undefined : ""}
      data-reading={phone && reading ? "" : undefined}
      data-tuning={phone && editing && stageOn ? "" : undefined}
      data-stage={stageOn ? "" : undefined}
      data-alone={alone ? "" : undefined}
      data-layout={phone ? look.layout : undefined}
      data-centred={phone && look.centred ? "" : undefined}
      data-playing={playing ? "" : undefined}
    >
      {stageOn && !covered ? (
        <Stage
          className={styles.stage}
          template={scene}
          aspect={phone ? "tall" : "wide"}
          coverUrl={track?.coverUrl ?? ""}
          lines={hidden || (phone && reading) ? NO_LINES : lines}
          media={visual.media}
          onTone={setLightScene}
          onLuma={phone ? undefined : onLuma}
        />
      ) : black ? null : (
        <Backdrop cover={track?.coverUrl ?? ""} open />
      )}
      {phone && look.layout === "backdrop" && !stageOn ? <CoverBack src={track?.coverUrl ?? ""} /> : null}

      {visual.chosen ? null : <LookChoice light={lightLook} onChosen={choose} />}
      <header ref={headerRef} className={styles.top} data-window-drag data-hold="">
        <GlyphButton icon="chevron-down" label={t("ui.karaoke.close")} className={styles.close} onClick={onClose} />
        {phone && opinion}
        {phone || onWeb ? null : (
          <div className={styles.windowButtons} data-window-controls>
            <GlyphButton
              icon="window-minimize"
              label={t("ui.window.minimize")}
              className={styles.window}
              onClick={() => canMinimizeWindow() && minimizeWindow()}
            />
            <GlyphButton
              icon={maximized ? "window-restore" : "window-maximize"}
              label={t(maximized ? "ui.window.restore" : "ui.window.maximize")}
              className={styles.window}
              onClick={toggleMaximizeWindow}
            />
            <GlyphButton icon="window-close" label={t("ui.window.close")} className={`${styles.window} ${styles.quit}`} onClick={closeWindow} />
          </div>
        )}
      </header>

      {stageOn ? <div className={styles.stageDim} /> : null}
      {phone ? (
        <div className={stageOn ? styles.stageZone : styles.zoneOff}>
          <section ref={columnRef} className={styles.left} onClick={dropPointerFocus}>
            <CoverControl src={track?.coverUrl ?? ""} playing={playing} />
            <h1 className={styles.title}>{title}</h1>
            <p className={styles.artist}>{artist}</p>
            {timeline}
            {transport}
            {track ? <PlayerTools onCollapse={onClose} track={track} lyrics={reading} onLyrics={() => setReading(!reading)} /> : null}
          </section>
        </div>
      ) : (
        <section ref={columnRef} className={desk.view} data-playing={playing ? "" : undefined} data-behind={stageOn ? "" : undefined} onClick={dropPointerFocus}>
          <CoverControl src={track?.coverUrl ?? ""} playing={playing} />
          <div className={desk.words}>
            <h1 className={desk.title}>{title}</h1>
            <p className={desk.artist}>{artist}</p>
            {stageOn ? null : opinion}
          </div>
        </section>
      )}

      {phone || !visual.chosen ? null : <Looks scene={stageOn} hidden={hidden} sceneOffered={visual.enabled} onStage={showStage} />}
      {phone ? (
        tools
      ) : visual.chosen ? (
        <div className={`${desk.pane} ${desk.dock}`} data-pane-rim="" data-hold="" onClick={dropPointerFocus}>
          {transport}
          {stageOn && track ? (
            <div className={desk.song}>
              <Cover src={track.coverUrl} size={44} />
              <p>{track.title}</p>
              <p>{track.artists}</p>
            </div>
          ) : null}
          {timeline}
          {stageOn ? opinion : null}
          <div className={desk.volume}>
            <button
              type="button"
              aria-label={t(level > 0 ? "ui.karaoke.mute" : "ui.karaoke.unmute")}
              className={desk.mute}
              onClick={() => {
                if (level === 0) return setLevel(restoreLevel.current);
                restoreLevel.current = level;
                playerEngine.setVolume(toVolumeGain(0));
              }}
            >
              <Icon name={volumeGlyph(level)} size={20} />
            </button>
            <Bar
              label={t("ui.karaoke.volume")}
              className={desk.level}
              value={level}
              valueNow={Math.round(level * 100)}
              valueMax={100}
              valueText={`${Math.round(level * 100)}%`}
              onChange={(fraction) => setLevel(fraction)}
              onStep={(direction) => setLevel(level + direction * VOLUME_STEP)}
            />
          </div>
          {tools}
        </div>
      ) : null}
      {!visual.chosen || hidden || (phone && !reading) ? null : stageOn && !phone ? <StageLyricsHelp track={track} /> : <LyricsColumn track={track} mode={mode} fontSize={phone ? LYRICS.fontSize : place.fontSize} />}
      {phone && editing && stageOn ? <SceneSheet /> : null}
      {hint ? <CornerHint onDone={hideHint} /> : null}
      {touring && !hint ? <SceneTour onDone={finishTour} /> : null}
      {lyricsReady && !hidden && track ? (
        <div className={stageOn ? styles.stageLayer : styles.zoneOff} data-stage-reveal={stageOn ? "" : undefined}>
          <MadeMark track={track} />
        </div>
      ) : null}
    </div>
  );
}
