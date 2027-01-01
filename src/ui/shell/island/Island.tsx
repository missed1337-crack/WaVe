import { PlayerMore } from "../popovers/PlayerMore";
import { SourceMark } from "../../components/SourceMark";
import { useEffect, useRef, useState, type CSSProperties, type JSX, type MouseEvent, type ReactNode, type WheelEvent } from "react";
import { useArranged } from "../../arrange/arrange";
import { onWeb } from "../../ports/platform";
import { Button } from "../../components/Button";
import { Cover } from "../../components/Cover";
import { IconButton } from "../../components/IconButton";
import { Marquee } from "../../components/Marquee";
import { Menu } from "../../components/Menu";
import { LAYER_ATTRIBUTE } from "../../components/layers";
import { Popover } from "../../components/Popover";
import { Tooltip } from "../../components/Tooltip";
import { ISLAND, POPOVER } from "../../geometry";
import { useCachedTrackIds } from "../../ports/catalog";
import { coverAccent } from "../../ports/color";
import { coverSrc } from "../../ports/covers";
import { useTranslation } from "../../ports/i18n";
import { MorphPlayIcon } from "../../ports/karaoke";
import { useIsTrackLiked, useLikeTrack, useUnlikeTrack } from "../../ports/library";
import { useStreamingReachable } from "../../ports/network";
import {
  currentFallback,
  keepVersion,
  rejectVersion,
  currentStreamFormat,
  isRadioContext,
  nextRepeatMode,
  playerEngine,
  playerOutputs,
  toVolumeGain,
  toVolumeLevel,
  usePlayerState,
} from "../../ports/player";
import { recsEnabled, useCurrentPick } from "../../ports/recs";
import { useCustomizationStore } from "../../ports/settings";
import { useAbLoopStore, useSleepTimer } from "../../ports/sound";
import { useDownloadProgress } from "../../ports/exports";
import { PocketButton } from "../../pocket/PocketButton";
import { DislikeButton } from "../../recs/DislikeButton";
import { NotInterestedMenu } from "../../recs/NotInterestedMenu";
import { useNotInterestedStore } from "../../recs/notInterested";
import { reasonText } from "../../recs/reasonText";
import { noticeText, UndoNotice } from "../../recs/UndoNotice";
import { useLook } from "../../ports/theme";
import { useTourDemo } from "../../tour/demo";
import { ArtistLinks } from "../ArtistLinks";
import { AddToPlaylistPopover } from "../popovers/AddToPlaylistPopover";
import { SOUND_TABS, SoundPopover, soundTitle, SoundTrailing, type SoundTab } from "../popovers/SoundPopover";
import { VolumePopover, wheelVolume } from "../popovers/VolumePopover";
import { useShellStore } from "../shellStore";
import { QUEUE_ID } from "../queue/QueuePanel";
import styles from "./Island.module.css";
import { Scrubber } from "./Scrubber";
import { stateLine, type StateLine } from "./stateLine";
import { VolumeLadder } from "./VolumeLadder";

type Panel = "add" | "sound" | "volume";

const WITH_ARTIST: ReadonlySet<StateLine["kind"]> = new Set(["reason", "wave", "radio-seed", "radio-queue"]);

const CODEC_NAMES: Record<string, string> = { opus: "Opus", aac: "AAC", mp3: "MP3" };

export function coverWash(accent: string, light: boolean): string {
  return `color-mix(in srgb, ${accent} ${light ? 9 : 18}%, transparent)`;
}

const TINT_PX = 64;

function useCoverTint(url: string | undefined, light: boolean): string {
  const fallback = light ? "rgba(0, 0, 0, 0.06)" : "rgba(255, 255, 255, 0.12)";
  const [tint, setTint] = useState<{ key: string; value: string } | null>(null);
  const key = `${url ?? ""}|${light}`;

  useEffect(() => {
    if (!url) return;
    let live = true;
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = TINT_PX;
        canvas.height = TINT_PX;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context || !live) return;
        context.drawImage(image, 0, 0, TINT_PX, TINT_PX);
        setTint({ key, value: coverWash(coverAccent(context.getImageData(0, 0, TINT_PX, TINT_PX).data, light), light) });
      } catch {
        // a tainted canvas keeps the grey wash
      }
    };
    image.src = coverSrc(url, TINT_PX, 1);
    return () => {
      live = false;
    };
  }, [url, light, key]);

  return tint?.key === key ? tint.value : fallback;
}

/** Buttons that leave a narrow player: "1" goes first. */
const SPARE: Record<string, string> = { "now-playing": "1", pocket: "2", shuffle: "", repeat: "" };

export function Island(): JSX.Element | null {
  const { t, locale } = useTranslation();
  const player = usePlayerState();
  const nowOpen = useShellStore((state) => state.nowOpen);
  const setNowOpen = useShellStore((state) => state.setNowOpen);
  const queueOpen = useShellStore((state) => state.queueOpen);
  const toggleQueue = useShellStore((state) => state.toggleQueue);
  const setQueueOpen = useShellStore((state) => state.setQueueOpen);
  const demo = useTourDemo();
  const track = player.currentTrack ?? demo;
  const liked = useIsTrackLiked(track?.id);
  const likeTrack = useLikeTrack();
  const unlikeTrack = useUnlikeTrack();
  const liking = useRef(false);
  const [pop, setPop] = useState(false);
  const reachable = useStreamingReachable();
  const sleep = useSleepTimer();
  const loopA = useAbLoopStore((state) => state.a);
  const loopB = useAbLoopStore((state) => state.b);
  const saving = useDownloadProgress();
  const look = useLook();
  const controls = useCustomizationStore((state) => state.playerControls);
  const tint = useCoverTint(track?.coverUrl || undefined, look.mode === "light");
  // shortcut: probed once per track, so a stream that finishes caching mid-play says so from the next play
  const cachedIds = useCachedTrackIds(player.currentTrack ? [player.currentTrack.id] : [], Boolean(player.currentTrack));

  const [panel, setPanel] = useState<Panel>("volume");
  const [open, setOpen] = useState(false);
  if (open && queueOpen) setOpen(false);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const shared = useRef<"sound" | "add">("sound");
  if (panel !== "volume") shared.current = panel;
  const [soundTab, setSoundTab] = useState<SoundTab>("eq");

  const pick = useCurrentPick();
  const notice = useNotInterestedStore((state) => state.notice);
  const well = useArranged("player", ["more", "add", "volume", "level", "now-playing", ...(onWeb ? [] : ["pocket"]), "queue"], (id) => id);
  const transport = useArranged("transport", ["shuffle", "previous", "play", "next", "repeat"], (id) => id);
  const rate = useArranged("rate", ["like", "dislike"], (id) => id);
  const [dislikeMenu, setDislikeMenu] = useState({ open: false, at: { x: 0, y: 0 } });
  const hasTrack = Boolean(track);

  useEffect(() => {
    if (!hasTrack) useNotInterestedStore.getState().setNotice(null);
  }, [hasTrack]);

  if (!track) return null;

  const playing = player.status === "playing" || player.status === "loading";
  const durationMs = player.durationMs > 0 ? player.durationMs : (track.durationMs ?? 0);
  const volumeLevel = toVolumeLevel(player.volume ?? 1);

  const toggle = (next: Panel) => (event: MouseEvent<HTMLButtonElement>) => {
    if (open && panel === next) {
      setOpen(false);
      return;
    }
    setAnchor(event.currentTarget);
    setPanel(next);
    setQueueOpen(false);
    setOpen(true);
  };

  const toggleLike = () => {
    if (liking.current) return;
    liking.current = true;
    const onSettled = () => {
      liking.current = false;
    };
    if (liked) unlikeTrack.mutate(track.id, { onSettled });
    else likeTrack.mutate(track, { onSettled });
    setPop(!liked);
  };

  const openPlayer = () => {
    setOpen(false);
    setNowOpen(!nowOpen);
  };

  // a popover trigger says expanded, not pressed; the open one is lit like a pressed toggle
  const expanded = (name: Panel) => {
    const on = open && panel === name;
    return { "aria-haspopup": "dialog" as const, "aria-expanded": on, tooltip: !on, className: on ? styles.on : undefined };
  };

  const standIn = currentFallback();
  const line = stateLine({
    offline: !reachable,
    sleepRemainingMs: sleep.remainingMs,
    playbackContext: player.playbackContext,
    queueTitles: player.queue.map((item) => item.title),
    currentIndex: player.currentIndex,
    autoplayFrom: player.autoplayFrom,
    reason: standIn ? null : reasonText(pick.reason, t),
    notice: player.outputSilent
      ? t(player.outputSilent === "system_muted" ? "ui.island.state.system_muted" : "ui.island.state.output_stopped")
      : notice
        ? noticeText(notice, t)
        : (saving?.error ?? null),
    downloads: saving && saving.total > 0 ? saving : null,
  });
  const lineText = (value: StateLine) => {
    if (value.kind === "offline") return t("ui.island.state.offline");
    if (value.kind === "sleep") return t("ui.island.state.sleep", { clock: value.clock });
    if (value.kind === "downloads") return t("ui.island.state.downloads", { done: value.done, total: value.total });
    if (value.kind === "reason" || value.kind === "notice") return value.text;
    if (value.kind === "wave") return t(`ui.home.wave.${value.mode}.tab`);
    if (value.kind === "radio-seed") return t("ui.island.state.radio_seed", { seed: value.seed });
    return t("ui.island.state.radio_queue");
  };
  const lineId = `${track.id}|${track.artists}|${player.streamSource ?? ""}`;
  const format = currentStreamFormat();
  const hint = standIn
    ? [
        t(standIn.reason.key, { ...standIn.reason.vars, reason: t(`ui.island.fallback_reason.${standIn.reason.vars.reason}`) }),
        ...(standIn.restarted ? [t("ui.island.fallback_restarted")] : []),
        t("ui.island.stand_in_hint"),
      ].join(" ")
    : cachedIds?.has(track.id)
      ? t("ui.island.cached")
      : format && format.bitrate > 0
        ? t("ui.island.bitrate", { codec: CODEC_NAMES[format.codec] ?? format.codec, bitrate: Math.round(format.bitrate / 1000) })
        : "";
  const repeatLabel = t(`player.repeat_${player.repeat}`);

  const onVolumeWheel = (event: WheelEvent<HTMLElement>) => wheelVolume(player.volume ?? 1, event.deltaY);

  const titles: Record<Panel, string> = { add: t("ui.add.title"), sound: soundTitle(soundTab, t, locale === "ru"), volume: t("ui.volume.title") };
  const width = shared.current === "sound" ? (SOUND_TABS.find((entry) => entry.id === soundTab)?.width ?? POPOVER.sound) : POPOVER.narrow;

  const buttons: Record<string, ReactNode> = {
    like: (
      <IconButton
        icon={liked ? "liked" : "like"}
        label={liked ? t("ui.island.unlike") : t("ui.island.like")}
        className={`${styles.like} ${styles.heart}`}
        data-like=""
        data-liked={liked ? "" : undefined}
        data-pop={pop ? "" : undefined}
        data-tour="like"
        onClick={toggleLike}
        onAnimationEnd={() => setPop(false)}
      />
    ),
    dislike: <DislikeButton track={track} className={styles.like} />,
    shuffle: (
      <IconButton
        icon="shuffle"
        active={player.shuffle}
        label={player.shuffle ? t("player.shuffle_on") : t("player.shuffle_off")}
        className={player.shuffle ? styles.on : undefined}
        onClick={() => playerEngine.setShuffle(!player.shuffle)}
      />
    ),
    previous: <IconButton className={styles.skip} icon="previous" label={t("ui.island.previous")} onClick={() => void playerEngine.skipPrevious()} />,
    play: (
      <Tooltip text={playing ? t("ui.island.pause") : t("ui.island.play")}>
        <button
          type="button"
          className={styles.play}
          data-playing={playing ? "" : undefined}
          aria-label={playing ? t("ui.island.pause") : t("ui.island.play")}
          aria-busy={player.status === "loading" || undefined}
          onClick={() => void playerEngine.togglePlayPause()}
        >
          <MorphPlayIcon playing={playing} size={32} />
        </button>
      </Tooltip>
    ),
    next: <IconButton className={styles.skip} icon="next" label={t("ui.island.next")} onClick={() => void playerEngine.skipNext()} />,
    repeat: (
      <IconButton
        icon={player.repeat === "one" ? "repeat-one" : "repeat"}
        label={repeatLabel}
        active={player.repeat !== "off"}
        className={player.repeat !== "off" ? styles.on : undefined}
        onClick={() => playerEngine.setRepeat(nextRepeatMode(player.repeat, isRadioContext(player.playbackContext)))}
      />
    ),
    more: (
      <PlayerMore
        track={track}
        show={(next, button) => {
          setAnchor(button);
          setSoundTab(next);
          setPanel("sound");
          setQueueOpen(false);
          setOpen(true);
        }}
      />
    ),
    add: <IconButton icon="playlist-add" label={t("ui.island.add")} {...expanded("add")} data-tour="add" onClick={toggle("add")} />,
    volume: <VolumeLadder level={volumeLevel} label={t("ui.island.volume")} {...expanded("volume")} onClick={toggle("volume")} onWheel={onVolumeWheel} />,
    level: (
      <input
        className={styles.volume}
        type="range"
        min="0"
        max="100"
        aria-label={t("ui.island.volume")}
        value={Math.round(volumeLevel * 100)}
        style={{ "--volume-level": `${volumeLevel * 100}%` } as CSSProperties}
        onChange={(event) => playerEngine.setVolume(toVolumeGain(event.currentTarget.valueAsNumber / 100))}
        onWheel={onVolumeWheel}
      />
    ),
    "now-playing": <IconButton icon="now-playing" label={t(nowOpen ? "ui.now.close" : "player.open_player")} active={nowOpen} className={nowOpen ? styles.on : undefined} onClick={openPlayer} />,
    pocket: <PocketButton />,
    queue: (
      <IconButton
        icon="queue"
        label={t("ui.island.queue")}
        aria-controls={QUEUE_ID}
        active={queueOpen}
        className={queueOpen ? styles.on : undefined}
        data-tour="queue"
        onClick={() => {
          setOpen(false);
          toggleQueue();
        }}
      />
    ),
  };
  const slots = ({ items, marks }: typeof well) =>
    items.map((id) => (
      <span key={id} className="arrange-slot" data-slot={id} data-spare={SPARE[id]} {...marks(id)}>
        {buttons[id]}
      </span>
    ));

  return (
    <div
      className={styles.bar}
      data-zone="player"
      data-island=""
      data-controls={controls}
      data-notice={notice || player.outputSilent ? "" : undefined}
      data-now={nowOpen ? "" : undefined}
      {...{ [LAYER_ATTRIBUTE]: "" }}
    >
      <div className={styles.now}>
        <div
          className={styles.open}
          data-tour="lyrics"
          onClick={openPlayer}
          onContextMenu={
            standIn || (recsEnabled && pick.track)
              ? (event: MouseEvent<HTMLElement>) => {
                  event.preventDefault();
                  setOpen(false);
                  setDislikeMenu({ open: true, at: { x: event.clientX, y: event.clientY } });
                }
              : undefined
          }
        >
          <Cover src={track.coverUrl ?? ""} size={50} radius={ISLAND.coverRadius} />
          <span className={styles.text}>
            <span className={styles.title} data-island-title="">
              <Marquee id={`${track.id}|${track.title}`}>{() => track.title}</Marquee>
            </span>
            <Tooltip text={hint}>
              {line ? (
                <span className={styles.artist} data-state-line="">
                  <Marquee id={`${lineId}|${line.kind === "sleep" ? "" : lineText(line)}`}>
                    {(copy) => (
                      <>
                        {WITH_ARTIST.has(line.kind) && track.artists ? (
                          <>
                            <SourceMark id={track.id} source={player.streamSource} />
                            <ArtistLinks track={track} focusable={!copy} />
                            {" · "}
                          </>
                        ) : null}
                        {lineText(line)}
                      </>
                    )}
                  </Marquee>
                </span>
              ) : (
                <span className={styles.artist}>
                  <Marquee id={lineId}>
                    {(copy) => (
                      <>
                        <SourceMark id={track.id} source={player.streamSource} />
                        <ArtistLinks track={track} focusable={!copy} />
                      </>
                    )}
                  </Marquee>
                </span>
              )}
            </Tooltip>
          </span>
          <button type="button" className={styles.hit} aria-label={t("ui.island.open_lyrics")} />
        </div>
        <span className={styles.rate} data-arrange="rate">
          {slots(rate)}
        </span>
        <span className={styles.live} aria-live="polite">
          {line?.kind === "notice" ? line.text : ""}
        </span>
        <UndoNotice />
        {player.outputSilent === "system_muted" ? (
          <Button variant="text" size="s" className={styles.unmute} onClick={() => void playerOutputs.unmute()}>
            {t("ui.island.unmute")}
          </Button>
        ) : null}
      </div>

      <div className={styles.centre}>
        <div className={styles.transport} data-arrange="transport">
          {slots(transport)}
        </div>
        <Scrubber positionMs={player.positionMs} durationMs={durationMs} tint={tint} loop={{ a: loopA, b: loopB }} />
      </div>

      <div className={styles.actions}>
        <div className={styles.well} data-arrange="player">
          {slots(well)}
        </div>
      </div>

      {standIn ? (
        <Menu
          open={dislikeMenu.open}
          anchor={null}
          at={dislikeMenu.at}
          onClose={() => setDislikeMenu((menu) => ({ ...menu, open: false }))}
          items={[
            { label: t("ui.island.keep_version"), onSelect: () => void keepVersion() },
            { label: t("ui.island.reject_version"), onSelect: () => void rejectVersion(track.id) },
          ]}
        />
      ) : pick.track ? (
        <NotInterestedMenu
          track={pick.track}
          open={dislikeMenu.open}
          at={dislikeMenu.at}
          onClose={() => setDislikeMenu((menu) => ({ ...menu, open: false }))}
        />
      ) : null}



      <VolumePopover open={open && panel === "volume"} anchor={anchor} onClose={() => setOpen(false)} onWheel={onVolumeWheel} />
      <Popover
        open={open && panel !== "volume"}
        anchor={anchor}
        onClose={() => setOpen(false)}
        title={titles[shared.current]}
        width={width}
        trailing={shared.current === "sound" ? <SoundTrailing tab={soundTab} /> : undefined}
      >
        {shared.current === "sound" ? (
          <SoundPopover tab={soundTab} />
        ) : (
          <AddToPlaylistPopover track={track} onDone={() => setOpen(false)} />
        )}
      </Popover>
    </div>
  );
}
