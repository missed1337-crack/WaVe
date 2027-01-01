import { useEffect, useState } from "react";
import { useTranslation } from "@/i18n";
import { MorphPlayIcon } from "@/ui/components/MorphPlayIcon";
import { Icon } from "@/ui/icons/Icon";
import { Bars } from "./Bars";
import { Cover } from "./Cover";
import { Marquee } from "./Marquee";
import { VolumeReadout } from "./Volume";
import type { NotchAction, NotchTrack } from "./contracts";
import type { IslandMode } from "./lib/geometry";
import { formatTime, positionAt, type PositionSample } from "./lib/playback";

const TICK_MS = 500;

interface CompactFaceProps {
  mode: IslandMode;
  sample: PositionSample | null;
  /** A camera sits in the middle: only the two sides can show something. */
  split: boolean;
  track: NotchTrack | null;
  playing: boolean;
  /** The volume the wheel has just set, for a moment in place of the song. */
  level: number | null;
  onAccent: (color: string) => void;
  onAction: (action: NotchAction) => void;
}

export function CompactFace({ mode, split, track, playing, sample, level, onAccent, onAction }: CompactFaceProps) {
  const { t } = useTranslation();
  const open = () => onAction({ type: "focusApp" });
  const wide = mode === "hover" && !split;
  if (!track) {
    return (
      <button type="button" className="compact compact-idle" aria-label={t("ui.notch.open_app")} onClick={open}>
        <Icon name="nuvo-mark" className="idle-glyph" size={18} />
        {wide ? <span className="idle-text">{t("ui.notch.open_app")}</span> : null}
      </button>
    );
  }
  return (
    <div className="compact" data-level={level === null ? undefined : ""}>
      <div className="compact-song">
        <button type="button" className="compact-cover" aria-label={t("ui.notch.open_app")} onClick={open}>
          <Cover src={track.coverUrl} size={wide ? 36 : 24} radius={wide ? 12 : 8} onAccent={onAccent} />
        </button>
        {wide ? (
          <>
            <button type="button" className="compact-title" onClick={open}>
              <Marquee key={track.id} text={track.title} />
              <span>{track.artist}</span>
            </button>
            <button type="button" className="compact-button" aria-label={t(playing ? "ui.island.pause" : "ui.island.play")} onClick={() => onAction({ type: "togglePlay" })}>
              <MorphPlayIcon playing={playing} size={22} />
            </button>
            <button type="button" className="compact-button" aria-label={t("ui.island.next")} onClick={() => onAction({ type: "next" })}>
              <Icon name="next" size={20} />
            </button>
          </>
        ) : (
          <>
            {split || !sample ? <span className="compact-gap" /> : <Clock sample={sample} ticking={playing && mode === "live"} />}
            <Bars playing={playing} />
          </>
        )}
      </div>
      {level === null ? null : <VolumeReadout level={level} />}
    </div>
  );
}

function Clock({ sample, ticking }: { sample: PositionSample; ticking: boolean }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!ticking) return;
    const timer = setInterval(() => tick((count) => count + 1), TICK_MS);
    return () => clearInterval(timer);
  }, [ticking]);
  return <span className="compact-time">{formatTime(positionAt(sample, Date.now()))}</span>;
}
