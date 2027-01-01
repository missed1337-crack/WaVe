import { useEffect, useRef, useState, type CSSProperties, type JSX } from "react";
import { useReducedEffects } from "../../effects";
import { genreSongs, playSongs, shuffled } from "../../ports/homeShelves";
import { useTranslation } from "../../ports/i18n";
import { drawPattern, GENRE_LIST, type Genre } from "./genrePatterns";
import styles from "./Genres.module.css";

const FRAME_MS = 1000 / 40;

/** The picture of a genre: made of dots, and moving only while it is pointed at or its music is on the way. */
function Pattern({ genre, moving }: { genre: Genre; moving: boolean }): JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null);
  const time = useRef(genre.start);
  const calm = useReducedEffects();
  useEffect(() => {
    const node = canvas.current;
    const context = node?.getContext("2d");
    if (!node || !context) return;
    let handle = 0;
    let last = 0;
    const draw = () => {
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const width = Math.max(1, Math.round(node.clientWidth * ratio));
      const height = Math.max(1, Math.round(node.clientHeight * ratio));
      if (node.width !== width) node.width = width;
      if (node.height !== height) node.height = height;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      drawPattern(context, genre, { width: node.clientWidth, height: node.clientHeight, time: time.current });
    };
    const tick = (at: number) => {
      handle = requestAnimationFrame(tick);
      if (at - last < FRAME_MS) return;
      time.current += Math.min(0.1, last ? (at - last) / 1000 : 0.025);
      last = at;
      draw();
    };
    const watcher = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(draw);
    watcher?.observe(node);
    draw();
    if (moving && !calm) handle = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(handle);
      watcher?.disconnect();
    };
  }, [genre, moving, calm]);
  return <canvas ref={canvas} className={styles.pattern} aria-hidden="true" />;
}

function Tile({ genre, index }: { genre: Genre; index: number }): JSX.Element {
  const { t } = useTranslation();
  const [near, setNear] = useState(false);
  const [state, setState] = useState<"still" | "loading" | "failed">("still");
  const play = async () => {
    if (state === "loading") return;
    setState("loading");
    const tracks = shuffled(await genreSongs(genre.query));
    if (tracks.length > 0) playSongs(tracks, 0, `genre:${genre.id}`);
    setState(tracks.length > 0 ? "still" : "failed");
  };
  return (
    <button
      type="button"
      className={styles.tile}
      style={{ "--i": index } as CSSProperties}
      data-loading={state === "loading" ? "" : undefined}
      aria-busy={state === "loading" || undefined}
      onPointerEnter={() => setNear(true)}
      onPointerLeave={() => setNear(false)}
      onClick={() => void play()}
    >
      <Pattern genre={genre} moving={near || state === "loading"} />
      <span className={styles.name}>{t(`ui.search.genre.${genre.id}`)}</span>
      {state === "failed" ? <span className={styles.failed}>{t("ui.home.wave.failed")}</span> : null}
    </button>
  );
}

/** Genres to start from when nothing is typed: a press plays one at once. */
export function Genres(): JSX.Element {
  const { t } = useTranslation();
  return (
    <section className={styles.genres} aria-label={t("ui.search.genres")}>
      <h2 className={styles.heading}>{t("ui.search.genres")}</h2>
      <div className={styles.grid}>
        {GENRE_LIST.map((genre, index) => (
          <Tile key={genre.id} genre={genre} index={index} />
        ))}
      </div>
    </section>
  );
}
