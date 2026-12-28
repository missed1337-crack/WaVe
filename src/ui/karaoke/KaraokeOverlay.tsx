import { useEffect, useRef, useState, type JSX } from "react";
import { useSwipeDown } from "../phone/swipeDown";
import { phone } from "../ports/platform";
import { useStudioOpen } from "../visual/studioOpen";
import { Karaoke } from "./Karaoke";
import { RISE_EASING, RISE_MS } from "./rise";
import styles from "./KaraokeOverlay.module.css";

const LEAVE_MS = 240;

export function KaraokeOverlay({ open, onClose }: { open: boolean; onClose(): void }): JSX.Element | null {
  const [mounted, setMounted] = useState(open);
  const [raised, setRaised] = useState(open);
  const panel = useRef<HTMLDivElement>(null);
  // the scene's own sheet lies over the player while it is tuned
  const tuning = useStudioOpen();
  useSwipeDown({ panel, enabled: phone && open && mounted && !tuning, leaveMs: LEAVE_MS, onClose });
  if (open && !mounted) setMounted(true);
  if (!open && raised) setRaised(false);

  useEffect(() => {
    if (open) {
      // two frames, so the browser has drawn the view below the window before it moves
      let frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => setRaised(true));
      });
      return () => cancelAnimationFrame(frame);
    }
    const timer = setTimeout(() => setMounted(false), RISE_MS);
    return () => clearTimeout(timer);
  }, [open]);

  if (!mounted) return null;
  const phase = !open ? "leaving" : raised ? "open" : "entering";
  return (
    <div
      ref={panel}
      className={styles.overlay}
      data-phase={phase}
      data-theme="dark"
      style={{ transitionDuration: `${RISE_MS}ms`, transitionTimingFunction: RISE_EASING }}
    >
      <Karaoke onClose={onClose} />
    </div>
  );
}
