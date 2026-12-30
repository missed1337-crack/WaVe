import { useEffect, useRef, useState, type JSX } from "react";
import { coverRadius } from "../geometry";
import { coverSrc } from "../ports/covers";
import styles from "./Cover.module.css";

export interface CoverProps {
  src: string;
  size: number;
  shape?: "square" | "circle";
  radius?: number;
  alt?: string;
  fetchPriority?: "low" | "high" | "auto";
}

/** The daemon already tried every source variant; what is left is a weak connection, and it may take a while to come back. */
const RETRY_MS = [250, 2_000, 8_000, 30_000];

interface Failure {
  url: string;
  attempt: number;
}

export function Cover({ src, size, shape = "square", radius, alt = "", fetchPriority }: CoverProps): JSX.Element {
  const url = coverSrc(src, size, window.devicePixelRatio);
  const [failure, setFailure] = useState<Failure | null>(null);
  const attempt = failure?.url === url ? failure.attempt : 0;
  const waiting = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(waiting.current), [url]);
  const givenUp = attempt > RETRY_MS.length;
  useEffect(() => {
    if (!givenUp) return;
    const again = () => setFailure(null);
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [givenUp]);

  const style = {
    width: size,
    height: size,
    borderRadius: shape === "circle" ? "50%" : (radius ?? coverRadius(size)),
  };

  return (
    <span className={styles.cover} style={style} data-cover={shape === "circle" ? "circle" : radius === 0 ? undefined : "square"}>
      {url && !givenUp ? (
        <img
          key={attempt}
          ref={showIfCached}
          className={styles.image}
          src={url}
          alt={alt}
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          fetchPriority={fetchPriority}
          draggable={false}
          onLoad={(event) => {
            event.currentTarget.dataset.loaded = "";
          }}
          onError={() => {
            const next = { url, attempt: attempt + 1 };
            if (attempt < RETRY_MS.length) waiting.current = window.setTimeout(() => setFailure(next), RETRY_MS[attempt]);
            else setFailure(next);
          }}
        />
      ) : null}
    </span>
  );
}

function showIfCached(image: HTMLImageElement | null) {
  if (image?.complete && image.naturalWidth > 0) image.dataset.loaded = "";
}
