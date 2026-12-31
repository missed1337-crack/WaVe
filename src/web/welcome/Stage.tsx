import { useLayoutEffect, useRef, useState, type CSSProperties, type JSX, type PointerEvent } from "react";
import { Icon } from "@/ui/icons/Icon";
import { calm, Figure } from "./Figure";
import { seekSong, toggleSong, useSong, type SongState } from "./song";
import type { Texts } from "./texts";
import styles from "./stage.module.css";

export const clock = (ms: number): string => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

/** How far down the line being sung stands. */
const NOW_AT = 0.3;
const JUMP_MS = 10_000;

function Lyrics({ lines, line }: Pick<SongState, "lines" | "line">): JSX.Element {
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

/** Bars to seek by. They are drawn, not measured: the song is not on the page before it is played. */
const BARS = 88;
const bars = Array.from({ length: BARS }, (_, index) => {
  const at = index / BARS;
  const parts = at < 0.09 ? 0.35 : at > 0.93 ? 0.4 : 0.72 + 0.28 * Math.sin(at * 21);
  const own = Math.abs(Math.sin(index * 12.9898) * 43758.5453) % 1;
  return Math.max(0.12, parts * (0.42 + 0.58 * own));
});
const drawn = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${BARS * 5} 60' preserveAspectRatio='none'>${bars
    .map((height, index) => `<rect x='${index * 5 + 1}' y='${(30 - height * 29).toFixed(1)}' width='3' height='${(height * 58).toFixed(1)}' rx='1.5'/>`)
    .join("")}</svg>`,
)}")`;

export function Seek({ t }: { t: Texts }): JSX.Element {
  const { positionMs, durationMs } = useSong();
  const whole = Math.max(1, durationMs);
  return (
    <div
      className={styles.bars}
      style={{ "--part": Math.min(1, positionMs / whole), "--bars": drawn } as CSSProperties}
      data-ready={durationMs > 0 || undefined}
    >
      <i aria-hidden="true" />
      <input
        type="range"
        aria-label={t.demo.seek}
        min={0}
        max={whole}
        step={1000}
        value={Math.min(positionMs, whole)}
        disabled={durationMs === 0}
        onChange={(event) => seekSong(Number(event.target.value))}
      />
    </div>
  );
}

/**
 * The cover from where it is published. On the site every `src` goes through the visitor's own player, which is not
 * there before the first press, so `srcSet` asks for it directly. When neither brings it, a figure takes its place.
 */
export function Cover({ figure = false }: { figure?: boolean }): JSX.Element {
  const { cover, step } = useSong();
  const [lost, setLost] = useState<string[]>([]);
  const way = cover && (["srcSet", "src"] as const).find((one) => (one === "srcSet" || step === "live") && !lost.includes(one + cover));
  if (way) return <img key={way} {...{ [way]: cover }} alt="" draggable={false} referrerPolicy="no-referrer" onError={() => setLost([...lost, way + cover])} />;
  return figure ? <Figure scene="planet" /> : <Icon name="track" size={24} />;
}

export function Stage({ t, onOpen }: { t: Texts; onOpen(): void }): JSX.Element {
  const song = useSong();
  const { step, playing, loading, positionMs, durationMs, colours, lines } = song;
  const live = step === "live";
  const note = step === "failed" ? t.demo.failed : loading ? t.demo.starting : live && !playing && positionMs === 0 ? t.demo.again : live ? t.demo.note : "";
  const lean = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "touch" || calm()) return;
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--x", ((event.clientX - box.left) / box.width - 0.5).toFixed(3));
    event.currentTarget.style.setProperty("--y", ((event.clientY - box.top) / box.height - 0.5).toFixed(3));
  };
  return (
    <div className={styles.frame} data-rise="">
      <div
        className={styles.stage}
        style={{ "--one": colours[0], "--two": colours[1] } as CSSProperties}
        data-playing={playing || undefined}
        data-words={lines.length > 0 || undefined}
        onPointerMove={lean}
      >
        <div className={styles.air} aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <button type="button" className={styles.sleeve} tabIndex={-1} aria-hidden="true" onClick={() => void toggleSong()}>
          <Cover figure />
          <span className={styles.shine} />
          <span className={styles.badge}>
            <Icon name="play" size={26} />
          </span>
        </button>
        <div className={styles.song}>
          <Figure scene="skull" className={styles.ghost} />
          <h3>{song.title}</h3>
          <p className={styles.by}>{song.artist}</p>
          {lines.length > 0 ? <Lyrics lines={lines} line={song.line} /> : <div className={styles.lyrics} />}
          <Seek t={t} />
          <div className={styles.time}>
            <span>{clock(positionMs)}</span>
            <span role="status">{note}</span>
            <span>{durationMs > 0 ? clock(durationMs) : ""}</span>
          </div>
          <div className={styles.deck}>
            <button type="button" className={styles.jump} aria-label={t.demo.back} disabled={!live} onClick={() => seekSong(positionMs - JUMP_MS)}>
              <Icon name="undo" size={20} />
              10
            </button>
            <button
              type="button"
              className={styles.play}
              aria-label={playing ? t.demo.pause : t.demo.play}
              aria-busy={loading}
              onClick={() => void toggleSong()}
            >
              <Icon name={playing ? "pause" : "play"} size={26} />
            </button>
            <button type="button" className={styles.jump} aria-label={t.demo.ahead} disabled={!live} onClick={() => seekSong(positionMs + JUMP_MS)}>
              10
              <Icon name="undo" size={20} className={styles.mirror} />
            </button>
            {live && (
              <button type="button" className={styles.on} onClick={onOpen}>
                {t.demo.on}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
