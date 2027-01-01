import { useEffect, useLayoutEffect, useRef, useState, type JSX } from "react";
import { lyricsCommands, useLyrics, type Line } from "../ports/lyrics";
import { playerEngine } from "../ports/player";
import styles from "./Now.module.css";

/** A line is lit a little before it is sung, so that the eye gets there in time. */
const AHEAD_MS = 160;

/** The line that is sung at this moment; -1 before the first. */
export function lineAt(lines: readonly Pick<Line, "fromMs">[], ms: number): number {
  let low = 0;
  let high = lines.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (lines[middle].fromMs <= ms) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

/** The words of the song pass by beside its cover. A press on a line goes there. */
export function NowLines({
  trackId,
  otherwise,
}: {
  trackId: string;
  /** Stands here while the song has no timed words. */ otherwise: JSX.Element;
}): JSX.Element {
  const all = useLyrics((state) => state.lines);
  const ready = useLyrics((state) => state.status === "ready" && state.synced && state.trackId === trackId);
  const [now, setNow] = useState(-1);
  const list = useRef<HTMLDivElement>(null);
  const lines = ready ? all : null;

  useEffect(() => {
    if (!lines) return;
    const follow = () => setNow(lineAt(lines, lyricsCommands.clock().atMs + AHEAD_MS));
    follow();
    return lyricsCommands.onFrame(follow);
  }, [lines]);

  useLayoutEffect(() => {
    const box = list.current;
    const line = box?.children[Math.max(0, now)] as HTMLElement | undefined;
    if (box) box.style.transform = `translateY(${-(line?.offsetTop ?? 0)}px)`;
  }, [now, lines]);

  if (!lines || lines.length === 0) return otherwise;
  return (
    <div className={styles.lines} data-own-drag="">
      <div ref={list} className={styles.roll}>
        {lines.map((line, index) => (
          <button
            key={index}
            type="button"
            tabIndex={-1}
            className={styles.line}
            data-at={index === now ? "now" : index < now ? "past" : undefined}
            onClick={() => playerEngine.seek(line.fromMs)}
          >
            {line.text || "•••"}
          </button>
        ))}
      </div>
    </div>
  );
}
