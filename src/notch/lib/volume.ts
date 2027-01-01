import { useEffect, useRef, useState } from "react";

/** The app's answer comes within a quarter of a second, with older values before it. */
export const SETTLE_MS = 700;
const COMEBACK = 50;

/** What a listener sees, 0 to 100: like in the app it is the root of the gain, so equal steps sound equal. */
export const levelOf = (gain: number | undefined): number => Math.round(Math.sqrt(Math.min(1, Math.max(0, gain ?? 1))) * 100);
export const gainOf = (level: number): number => (level / 100) ** 2;

export interface Volume {
  level: number;
  set(level: number): void;
  step(by: number): void;
  toggleMute(): void;
  /** While the slider is held nothing that comes from the app moves it. */
  hold(held: boolean): void;
}

/** The volume of the app, moved at once by the hand: what the app says counts again once it has caught up. */
export function useVolume(gain: number | undefined, send: (gain: number) => void): Volume {
  const [own, setOwn] = useState<number | null>(null);
  const [held, setHeld] = useState(false);
  const heard = levelOf(gain);
  const level = own ?? heard;
  // several steps of the wheel can come before the next render
  const latest = useRef(level);
  latest.current = level;
  const loud = useRef(COMEBACK);

  useEffect(() => {
    if (own === null || held) return;
    const timer = setTimeout(() => setOwn(null), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [own, held]);

  const set = (next: number) => {
    const to = Math.round(Math.min(100, Math.max(0, next)));
    if (to === latest.current) return;
    latest.current = to;
    setOwn(to);
    send(gainOf(to));
  };
  return {
    level,
    set,
    step: (by) => set(latest.current + by),
    toggleMute: () => {
      if (latest.current === 0) return set(loud.current);
      loud.current = latest.current;
      set(0);
    },
    hold: setHeld,
  };
}
