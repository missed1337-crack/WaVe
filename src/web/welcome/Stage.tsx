import { useLayoutEffect, useRef, type CSSProperties, type JSX } from "react";
import { Icon } from "@/ui/icons/Icon";
import { Figure } from "./Figure";
import type { Texts } from "./texts";
import styles from "./welcome.module.css";

export interface StageView {
  title: string;
  artist: string;
  cover: string;
  /** Two colours of the cover. */
  colours: [string, string] | null;
  playing: boolean;
  positionMs: number;
  durationMs: number;
  lines: string[];
  line: number | null;
}

/** Until the song has started: its name, and nothing of it yet. */
export const WAITING: StageView = {
  title: "Случайно Наступил На Шприц",
  artist: "VILLIAN",
  cover: "",
  colours: null,
  playing: false,
  positionMs: 0,
  durationMs: 0,
  lines: [],
  line: null,
};

export interface StageProps {
  view: StageView;
  t: Texts;
  busy: boolean;
  note: string;
  onPlay(): void;
  onSeek(ms: number): void;
  /** Goes to the player with the song on; only once there is one. */
  onOpen: (() => void) | null;
}

const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

/** How far down the line being sung stands. */
const NOW_AT = 0.2;

function Lyrics({ lines, line }: Pick<StageView, "lines" | "line">): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const list = ref.current;
    const now = list?.children[Math.max(0, line ?? 0)] as HTMLElement | undefined;
    if (list?.parentElement && now) list.style.transform = `translateY(${list.parentElement.clientHeight * NOW_AT - now.offsetTop}px)`;
  }, [line, lines]);
  return (
    <div className={styles.lyrics} aria-hidden="true">
      <div ref={ref}>
        {lines.map((text, index) => (
          <p key={index} data-now={index === line || undefined} data-past={line !== null && index < line ? "" : undefined}>
            {text || "···"}
          </p>
        ))}
      </div>
    </div>
  );
}

export function Stage({ view, t, busy, note, onPlay, onSeek, onOpen }: StageProps): JSX.Element {
  const { playing, positionMs, durationMs, colours } = view;
  const part = durationMs > 0 ? Math.min(1, positionMs / durationMs) : 0;
  const look = { "--one": colours?.[0] ?? "#1a1d27", "--two": colours?.[1] ?? "#39415a", "--part": part } as CSSProperties;
  return (
    <div className={styles.stage} style={look} data-playing={playing || undefined} data-started={onOpen ? "" : undefined}>
      <div className={styles.air} aria-hidden="true" />
      <div className={styles.sleeve}>
        {view.cover ? <img src={view.cover} alt="" draggable={false} /> : <Figure scene="planet" cell={5} />}
      </div>
      <div className={styles.song}>
        <h3>{view.title}</h3>
        <p className={styles.by}>{view.artist}</p>
        {view.lines.length > 0 ? <Lyrics lines={view.lines} line={view.line} /> : <div className={styles.lyrics} />}
        <div className={styles.deck}>
          <button type="button" className={styles.play} aria-label={playing ? t.demo.pause : t.demo.play} aria-busy={busy} onClick={onPlay}>
            <Icon name={playing ? "pause" : "play"} size={24} />
          </button>
          <div className={styles.time}>
            <input
              type="range"
              aria-label={t.demo.seek}
              min={0}
              max={Math.max(1, durationMs)}
              step={1000}
              value={Math.min(positionMs, Math.max(1, durationMs))}
              disabled={durationMs === 0}
              onChange={(event) => onSeek(Number(event.target.value))}
            />
            <span>{clock(positionMs)}</span>
            <span role="status">{note}</span>
            <span>{durationMs > 0 ? clock(durationMs) : ""}</span>
          </div>
        </div>
        {onOpen && (
          <button type="button" className={styles.soft} onClick={onOpen}>
            {t.demo.on}
          </button>
        )}
      </div>
    </div>
  );
}
