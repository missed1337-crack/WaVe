import { useEffect, type JSX } from "react";
import { usePlayerStore } from "../ports/player";
import { usePlayerLook } from "./playerLook";
import { coverSrc } from "../ports/covers";
import styles from "./LookRows.module.css";

export function backdropUrl(src: string): string {
  return coverSrc(src, Math.max(window.innerWidth, window.innerHeight * 0.74), Math.min(2, window.devicePixelRatio));
}

function useWarmCover(src: string | undefined, priority: "low" | "high") {
  useEffect(() => {
    if (!src) return;
    const image = new Image();
    image.fetchPriority = priority;
    image.src = backdropUrl(src);
    void image.decode?.().catch(() => undefined);
    return () => image.removeAttribute("src");
  }, [src, priority]);
}

// Stay mounted across mini-player and fullscreen transitions, keeping the decoded image alive.
export function WarmPhoneCovers() {
  const enabled = usePlayerLook((state) => state.layout === "backdrop");
  const current = usePlayerStore((state) => state.currentTrack?.coverUrl);
  const next = usePlayerStore((state) => state.queue?.[state.currentIndex + 1]?.coverUrl);
  useWarmCover(enabled ? current : undefined, "high");
  useWarmCover(enabled ? next : undefined, "low");
  return null;
}

export function CoverBack({ src }: { src: string }): JSX.Element {
  const full = backdropUrl(src);
  const preview = coverSrc(src, 44, window.devicePixelRatio);
  return (
    <div className={styles.back} aria-hidden="true" data-cover-back="">
      {preview && preview !== full && (
        <img
          key={"small-" + preview}
          src={preview}
          alt=""
          draggable={false}
          decoding="sync"
          onError={(event) => {
            event.currentTarget.hidden = true;
          }}
        />
      )}
      {full && (
        <img
          key={full}
          src={full}
          alt=""
          draggable={false}
          decoding="sync"
          fetchPriority="high"
          onLoad={(event) => {
            const small = event.currentTarget.previousElementSibling;
            if (small instanceof HTMLImageElement) small.hidden = true;
          }}
          onError={(event) => {
            event.currentTarget.hidden = true;
          }}
        />
      )}
      <span className={styles.backDim} />
    </div>
  );
}
