import { Icon } from "@/ui/icons/Icon";
import { useState, useEffect } from "react";
import { formatTime, positionAt, type PositionSample } from "./lib/playback";
import { Cover } from "./Cover";
import { Marquee } from "./Marquee";
import type { NotchTrack } from "./contracts";
import type { IslandMode } from "./lib/geometry";

interface CompactFaceProps {
  mode: IslandMode;
  sample?: PositionSample | null;
  split: boolean;
  track: NotchTrack | null;
  playing: boolean;
  accent: string;
  onAccent: (color: string) => void;
  onFocusApp: () => void;
}

export function CompactFace({ mode, split, track, playing, sample, onAccent, onFocusApp }: CompactFaceProps) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!playing || mode === "expanded") return;
    const timer = setInterval(() => tick(n => n + 1), 500);
    return () => clearInterval(timer);
  }, [playing, mode]);
  if (!track) {
    return (
      <div className="compact compact-idle">
        <Icon name="nuvo-mark" className="idle-glyph" size={18} />
      </div>
    );
  }
  return (
    <div className="compact">
      <button type="button" className="compact-cover" aria-label="Open WaVe" onClick={onFocusApp}>
        <Cover src={track.coverUrl} size={22} radius={5} onAccent={onAccent} />
      </button>
      {mode === "hover" && !split ? (
        <button type="button" className="compact-title" onClick={onFocusApp}>
          <Marquee text={track.title} />
        </button>
      ) : (
        <span className="compact-gap" />
      )}
      <span style={{ whiteSpace: "nowrap", fontSize: 12, fontVariantNumeric: "tabular-nums" }}>
        {formatTime(sample ? positionAt(sample, Date.now()) : 0)} <span style={{opacity: .55}}>/ {formatTime(track.durationMs)}</span>
      </span>
    </div>
  );
}
