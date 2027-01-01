import { useRef, type PointerEvent } from "react";
import { useTranslation } from "@/i18n";
import { MorphPlayIcon } from "@/ui/components/MorphPlayIcon";
import { Icon } from "@/ui/icons/Icon";
import { AddPage } from "./AddPage";
import { Cover } from "./Cover";
import { LyricsPage } from "./LyricsPage";
import { Marquee } from "./Marquee";
import { Scrubber } from "./Scrubber";
import { VolumeReadout, VolumeTile } from "./Volume";
import type { NotchAction, NotchPlaylists, NotchState, NotchTrack } from "./contracts";
import type { NotchPage } from "./lib/geometry";
import type { LyricLine, PositionSample } from "./lib/playback";
import type { Volume } from "./lib/volume";

const SWIPE_PX = 40;
const NAMES = { now: "ui.notch.song", lyrics: "ui.notch.lyrics", upNext: "ui.notch.up_next", add: "ui.add.title" } as const;

interface ExpandedFaceProps {
  state: NotchState & { track: NotchTrack };
  sample: PositionSample;
  page: NotchPage;
  pages: NotchPage[];
  live: boolean;
  lines: LyricLine[];
  lineIndex: number;
  playlists: NotchPlaylists | null;
  volume: Volume;
  /** The wheel has just moved the volume. */
  turning: boolean;
  onPage: (page: NotchPage) => void;
  onFlip: (direction: number) => void;
  onAction: (action: NotchAction) => void;
  onHold: (holding: boolean) => void;
  onAdded: () => void;
}

export function ExpandedFace(props: ExpandedFaceProps) {
  const { state, page, pages, volume, turning, onPage, onFlip, onAction } = props;
  const { t } = useTranslation();
  const adding = page === "add";
  const swipe = useRef<{ x: number; y: number } | null>(null);

  const layer = (name: NotchPage) => ({
    className: `page ${name}`,
    "data-on": page === name,
    "data-side": adding || name === "add" ? undefined : pages.indexOf(name) < pages.indexOf(page) ? "left" : "right",
  });

  return (
    <div
      className="expanded"
      data-view={page}
      onPointerDown={(event: PointerEvent) => {
        const control = (event.target as Element).closest("[data-control]");
        swipe.current = event.pointerType === "touch" && !control ? { x: event.clientX, y: event.clientY } : null;
      }}
      onPointerUp={(event: PointerEvent) => {
        const from = swipe.current;
        swipe.current = null;
        if (!from) return;
        const dx = event.clientX - from.x;
        if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(event.clientY - from.y)) onFlip(-Math.sign(dx));
      }}
    >
      <header className="head">
        {adding ? (
          <h2 className="word" aria-current="true">
            {t(NAMES.add)}
          </h2>
        ) : (
          pages.map((name) => (
            <button key={name} type="button" className="word" aria-current={page === name || undefined} onClick={() => onPage(name)}>
              {t(NAMES[name])}
            </button>
          ))
        )}
        <span className="head-gap">{turning && page !== "now" ? <VolumeReadout level={volume.level} /> : null}</span>
        <button
          type="button"
          className="tool"
          data-turned={adding || undefined}
          aria-label={t(adding ? "ui.notch.back" : NAMES.add)}
          onClick={() => onPage(adding ? "now" : "add")}
        >
          <Icon name="add" size={20} />
        </button>
        <button type="button" className="tool" aria-label={t("ui.notch.open_app")} onClick={() => onAction({ type: "focusApp" })}>
          <Icon name="external" size={18} />
        </button>
      </header>
      <div className="pages">
        <div {...layer("now")}>
          <NowPage {...props} />
        </div>
        {pages.includes("lyrics") && (
          <div {...layer("lyrics")}>
            <LyricsPage lines={props.lines} index={props.lineIndex} />
          </div>
        )}
        {pages.includes("upNext") && (
          <div {...layer("upNext")}>
            <UpNextPage tracks={state.upNext} onAction={onAction} />
          </div>
        )}
        <div {...layer("add")}>{adding && <AddPage trackId={state.track.id} playlists={props.playlists} onAction={onAction} onDone={props.onAdded} />}</div>
      </div>
    </div>
  );
}

function NowPage({ state, sample, live, volume, onAction, onHold }: ExpandedFaceProps) {
  const { t } = useTranslation();
  const { track } = state;
  const playing = state.status === "playing" || state.status === "loading";
  return (
    <>
      <div className="song">
        <button type="button" className="song-cover" aria-label={t("ui.notch.open_app")} onClick={() => onAction({ type: "focusApp" })}>
          <Cover src={track.coverUrl} size={76} radius={20} />
        </button>
        <button type="button" className="song-names" onClick={() => onAction({ type: "focusApp" })}>
          <Marquee key={track.id} text={track.title} />
          <span>{track.artist}</span>
        </button>
        <button type="button" className="tile like" aria-label={t("ui.island.like")} aria-pressed={state.liked} onClick={() => onAction({ type: "like" })}>
          <Icon name={state.liked ? "liked" : "like"} size={20} />
        </button>
      </div>
      <Scrubber sample={sample} live={live} onSeek={(positionMs) => onAction({ type: "seek", positionMs })} onHold={onHold} />
      <div className="controls">
        <button type="button" className="tile previous" aria-label={t("ui.island.previous")} onClick={() => onAction({ type: "prev" })}>
          <Icon name="previous" size={24} />
        </button>
        <button
          type="button"
          className="tile play"
          aria-label={t(playing ? "ui.island.pause" : "ui.island.play")}
          onClick={() => onAction({ type: "togglePlay" })}
        >
          <MorphPlayIcon playing={playing} size={28} />
        </button>
        <button type="button" className="tile next" aria-label={t("ui.island.next")} onClick={() => onAction({ type: "next" })}>
          <Icon name="next" size={24} />
        </button>
        <VolumeTile volume={volume} onHold={onHold} />
      </div>
    </>
  );
}

function UpNextPage({ tracks, onAction }: { tracks: NotchTrack[]; onAction: (action: NotchAction) => void }) {
  return (
    <ul className="rows">
      {tracks.map((track) => (
        <li key={track.id}>
          <button type="button" className="row" onClick={() => onAction({ type: "playUpNext", trackId: track.id })}>
            <Cover src={track.coverUrl} size={38} radius={11} />
            <span className="row-text">
              <span className="row-title">{track.title}</span>
              <span className="row-meta">{track.artist}</span>
            </span>
            <span className="row-mark">
              <Icon name="play" size={18} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
