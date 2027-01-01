import { useEffect, useState } from "react";
import { useTranslation } from "@/i18n";
import { useDrag } from "./lib/drag";
import { formatTime, positionAt, type PositionSample } from "./lib/playback";

const TICK_MS = 250;

interface ScrubberProps {
  sample: PositionSample;
  live: boolean;
  onSeek: (positionMs: number) => void;
  onHold: (holding: boolean) => void;
}

export function Scrubber({ sample, live, onSeek, onHold }: ScrubberProps) {
  const { t } = useTranslation();
  const [now, setNow] = useState(() => Date.now());
  const [drag, setDrag] = useState<{ ms: number; sample: PositionSample } | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!live) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, [live]);

  const duration = sample.durationMs;
  const dragMs = drag && (dragging || drag.sample === sample) ? drag.ms : null;
  const position = dragMs ?? positionAt(sample, live ? now : sample.sampledAt);
  const fraction = duration > 0 ? Math.min(1, Math.max(0, position / duration)) : 0;

  const handlers = useDrag({
    onDrag: (share) => {
      setDragging(true);
      setDrag({ ms: Math.round(share * duration), sample });
      onHold(true);
    },
    onEnd: (share) => {
      setDragging(false);
      if (share === null) setDrag(null);
      else {
        const target = Math.round(share * duration);
        setDrag({ ms: target, sample });
        onSeek(target);
      }
      onHold(false);
    },
  });

  return (
    <div className="scrubber">
      <span className="scrubber-time">{formatTime(position)}</span>
      <div
        className="scrubber-track"
        data-control=""
        data-dragging={dragging}
        role="slider"
        aria-label={t("ui.island.seek")}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration / 1000)}
        aria-valuenow={Math.round(position / 1000)}
        aria-valuetext={formatTime(position)}
        {...(duration > 0 ? handlers : {})}
      >
        <span className="scrubber-rail">
          <span className="scrubber-fill" style={{ transform: `translateX(${(fraction - 1) * 100}%)` }} />
        </span>
      </div>
      <span className="scrubber-time">{formatTime(duration)}</span>
    </div>
  );
}
