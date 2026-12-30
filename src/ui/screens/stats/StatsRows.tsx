import { useMemo, useState, type CSSProperties, type JSX, type MouseEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Cover } from "../../components/Cover";
import { Menu } from "../../components/Menu";
import { Popover } from "../../components/Popover";
import { Icon } from "../../icons/Icon";
import { saveSong } from "../../ports/exports";
import { useTranslation } from "../../ports/i18n";
import { phone } from "../../ports/platform";
import { revealLocalTrack } from "../../ports/localFiles";
import { playerEngine, usePlayerStore, type Track } from "../../ports/player";
import { rowTrack, type StatsRow } from "../../ports/stats";
import { songMenuNotInterested } from "../../recs/notInterested";
import { navigateWithTransition } from "../../shell/navigate";
import { AddToPlaylistPopover } from "../../shell/popovers/AddToPlaylistPopover";
import { useUnavailable } from "../entity/EntityTracks";
import { trackMenuHead, trackMenuItems, type TrackMenuActions } from "../entity/trackMenu";
import { openLyricsTool } from "../lyrics/lyricsTools";
import { MediaRow } from "../MediaRow";
import { openArtist } from "../../shell/openArtist";
import { SongCover } from "./SongCover";
import styles from "./Stats.module.css";

export const trackHref = (id: string) => `/stats/track?id=${encodeURIComponent(id)}`;
export const artistHref = (key: string) => `/stats/artist?key=${encodeURIComponent(key)}`;

const CONTEXT = "stats";

function Move({ row }: { row: StatsRow }): JSX.Element | null {
  const { t } = useTranslation();
  if (row.isNew) return <span className={styles.move}>{t("ui.stats.new")}</span>;
  if (!row.rankDelta) return null;
  const up = row.rankDelta > 0;
  return (
    <span className={styles.move} aria-label={t(up ? "ui.stats.rank_up" : "ui.stats.rank_down", { count: Math.abs(row.rankDelta) })}>
      <Icon name={up ? "chevron-up" : "chevron-down"} size={16} />
      {Math.abs(row.rankDelta)}
    </span>
  );
}

function Rank({ row }: { row: StatsRow }): JSX.Element {
  return (
    <span className={styles.rank}>
      {row.rank}
      <Move row={row} />
    </span>
  );
}

/** How much of the leader's listening a row has; drawn as the light behind it. */
const weight = (row: StatsRow, rows: readonly StatsRow[]) => ({ "--w": row.plays / Math.max(1, ...rows.map((item) => item.plays)) }) as CSSProperties;

const PODIUM = 3;
const PODIUM_PX = phone ? [104, 82, 82] : [136, 108, 108];

/** The first three, side by side, the first in the middle and the largest. */
function Podium({
  rows,
  meta,
  round = false,
  onPick,
  onMenu,
}: {
  rows: readonly StatsRow[];
  meta: (row: StatsRow) => string;
  round?: boolean;
  onPick: (row: StatsRow) => void;
  onMenu?: (row: StatsRow, event: MouseEvent<HTMLButtonElement>) => void;
}): JSX.Element {
  return (
    <div className={styles.podium}>
      {rows.map((row, index) => (
        <button key={row.id} type="button" className={styles.place} data-place={index + 1} data-stats-row="" onClick={() => onPick(row)} onContextMenu={onMenu ? (event) => onMenu(row, event) : undefined}>
          <span className={styles.placeCover} data-round={round ? "" : undefined}>
            <SongCover id={row.id} src={row.coverUrl} size={PODIUM_PX[index]} radius={round ? PODIUM_PX[index] / 2 : 18} />
            <b>{index + 1}</b>
          </span>
          <span className={styles.placeTitle}>{row.title}</span>
          <span className={styles.placeNote}>{meta(row)}</span>
        </button>
      ))}
    </div>
  );
}

interface MenuState {
  track: Track;
  anchor: HTMLElement | null;
  at?: { x: number; y: number };
}

export function useSongMenu(): {
  open(track: Track, anchor: HTMLElement | null, at?: { x: number; y: number }): void;
  layers: JSX.Element;
} {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [add, setAdd] = useState<{ track: Track; anchor: HTMLElement | null } | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const actions: TrackMenuActions = {
    t,
    playNext: (track) => playerEngine.playNext(track),
    addToQueue: (track) => playerEngine.addToQueue(track),
    addToPlaylist: (track) => {
      setAdd({ track, anchor: menu?.anchor ?? null });
      setAddOpen(true);
    },
    startRadio: (track) => void playerEngine.startRadioStation(track),
    goToArtist: openArtist,
    goToAlbum: (albumId) => navigateWithTransition(navigate, `/collection?type=album&id=${encodeURIComponent(albumId)}`),
    editLyrics: (track) => openLyricsTool(track, "edit"),
    translateLyrics: (track) => openLyricsTool(track, "translate"),
    remove: () => undefined,
    notInterested: songMenuNotInterested,
    saveAsFile: (track) => void saveSong(track),
    showInFolder: (track) => revealLocalTrack(track.id),
  };
  return {
    open: (track, anchor, at) => {
      setMenu({ track, anchor, at });
      setMenuOpen(true);
    },
    layers: (
      <>
        <Menu
          open={menuOpen}
          anchor={menu?.anchor ?? null}
          at={menu?.at}
          onClose={() => setMenuOpen(false)}
          head={menu ? trackMenuHead(menu.track) : undefined}
          items={menu ? trackMenuItems(menu.track, {}, actions) : []}
        />
        <Popover open={addOpen} anchor={add?.anchor ?? null} onClose={() => setAddOpen(false)} title={t("ui.add.title")} width={320}>
          {add ? <AddToPlaylistPopover track={add.track} onDone={() => setAddOpen(false)} /> : null}
        </Popover>
      </>
    ),
  };
}

export interface SongRowsProps {
  rows: readonly StatsRow[];
  /** Beside the name of the artist on the narrow screen, at the end of the row on the wide one. */
  meta: (row: StatsRow) => string;
  /** Behind it, where there is room. */
  time?: (row: StatsRow) => string;
  ranked?: boolean;
  podium?: boolean;
}

export function SongRows({ rows, meta, time, ranked = false, podium = false }: SongRowsProps): JSX.Element {
  const { t } = useTranslation();
  const currentId = usePlayerStore((state) => state.currentTrack?.id ?? null);
  const list = useMemo(
    () =>
      rows.flatMap((row) => {
        const track = rowTrack(row.track);
        return track ? [{ row, track }] : [];
      }),
    [rows],
  );
  const tracks = useMemo(() => list.map((item) => item.track), [list]);
  const unavailable = useUnavailable(tracks);
  const menu = useSongMenu();
  const playable = tracks.filter((track) => unavailable(track) === null);
  const stand = podium && list.length > PODIUM;
  const trackOf = (row: StatsRow) => list.find((item) => item.row === row)?.track;
  return (
    <div className={styles.rows}>
      {stand ? (
        <Podium
          rows={list.slice(0, PODIUM).map(({ row }) => row)}
          meta={meta}
          onPick={(row) => {
            const track = trackOf(row);
            if (track && unavailable(track) === null) void playerEngine.playTrack(track, playable, CONTEXT, "");
          }}
          onMenu={(row, event) => {
            event.preventDefault();
            const track = trackOf(row);
            if (track) menu.open(track, event.currentTarget, { x: event.clientX, y: event.clientY });
          }}
        />
      ) : null}
      {list.slice(stand ? PODIUM : 0).map(({ row, track }) => (
        <div key={row.id} className={styles.rankedRow} data-stats-row="" style={ranked ? weight(row, rows) : undefined}>
          {ranked ? <Rank row={row} /> : null}
          <MediaRow
            className={styles.mediaRow}
            leading={
              <button
                type="button"
                className={styles.playCover}
                aria-label={t("ui.stats.play_song", { title: row.title })}
                disabled={unavailable(track) !== null}
                onClick={(event) => {
                  event.stopPropagation();
                  void playerEngine.playTrack(track, playable, CONTEXT, "");
                }}
              >
                <SongCover id={row.id} src={row.coverUrl} size={48} radius={11} fetchPriority="low" />
                <span className={styles.playGlyph}>
                  <Icon name="play" size={20} />
                </span>
              </button>
            }
            title={row.title}
            subtitle={phone ? [row.subtitle, meta(row)].filter(Boolean).join(" · ") : row.subtitle}
            meta={phone ? undefined : [meta(row), time?.(row)].filter(Boolean).join(" · ") || undefined}
            active={track.id === currentId}
            onActivate={unavailable(track) === null ? () => void playerEngine.playTrack(track, playable, CONTEXT, "") : undefined}
            onContextMenu={(event) => {
              event.preventDefault();
              menu.open(track, event.currentTarget, { x: event.clientX, y: event.clientY });
            }}
            menuLabel={t("ui.entity.more")}
            onMenu={(anchor) => menu.open(track, anchor)}
          />
        </div>
      ))}
      {menu.layers}
    </div>
  );
}

export function GroupRows({
  rows,
  meta,
  time,
  radius = 11,
  open,
}: {
  rows: readonly StatsRow[];
  meta: (row: StatsRow) => string;
  time?: (row: StatsRow) => string;
  radius?: number;
  open?: (row: StatsRow) => string | null;
}): JSX.Element {
  const navigate = useNavigate();
  const go = (row: StatsRow) => {
    const href = open?.(row);
    if (href) navigateWithTransition(navigate, href);
  };
  const stand = rows.length > PODIUM && rows.slice(0, PODIUM).every((row) => row.coverUrl);
  return (
    <div className={styles.rows}>
      {stand ? <Podium rows={rows.slice(0, PODIUM)} meta={meta} round={radius > 20} onPick={go} /> : null}
      {rows.slice(stand ? PODIUM : 0).map((row) => {
        const href = open?.(row) ?? null;
        return (
          <div key={row.id} className={styles.rankedRow} data-stats-row="" style={weight(row, rows)}>
            <Rank row={row} />
            <MediaRow
              className={styles.mediaRow}
              leading={<Cover src={row.coverUrl ?? ""} size={48} radius={radius} fetchPriority="low" />}
              title={row.title}
              // beside the name it would leave the narrow screen no room for the name itself
              subtitle={phone ? [row.subtitle, meta(row)].filter(Boolean).join(" · ") : row.subtitle}
              meta={phone ? undefined : [meta(row), time?.(row)].filter(Boolean).join(" · ") || undefined}
              onActivate={href ? () => navigateWithTransition(navigate, href) : undefined}
            />
          </div>
        );
      })}
    </div>
  );
}
