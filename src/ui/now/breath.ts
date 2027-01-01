import { useEffect, type RefObject } from "react";
import { useReducedEffects } from "../effects";
import { usePlaying } from "../ports/player";
import { subscribeSpectrum } from "../ports/sound";
import { isWindowVisible } from "../ports/window";
import { createPulse } from "../screens/home/wave/pulse";

/** Closed cells of the mask over the cover: with this radius the dots touch and the picture is whole. */
const WHOLE_PX = 7;
/** How far a drum opens it again. */
const OPEN_PX = 2.7;

/** With every drum the picture falls into dots for a moment, and what lies under it, the swarm, shows through. */
export function useBreath(picture: RefObject<HTMLElement | null>, wanted = true): void {
  const playing = usePlaying();
  const calm = useReducedEffects();
  useEffect(() => {
    if (!playing || calm || !wanted) return;
    const pulse = createPulse();
    const stop = subscribeSpectrum(({ bands, wave, sampleRate }) => pulse.hear(bands, wave, sampleRate));
    let last = 0;
    let drawn = WHOLE_PX;
    let handle = requestAnimationFrame(function step(at) {
      handle = requestAnimationFrame(step);
      if (!isWindowVisible()) return;
      pulse.step(Math.min(0.05, last ? (at - last) / 1000 : 0.016));
      last = at;
      const next = WHOLE_PX - pulse.now.kick * OPEN_PX;
      if (Math.abs(next - drawn) < 0.05) return;
      drawn = next;
      picture.current?.style.setProperty("--beat-dot", `${next.toFixed(2)}px`);
    });
    return () => {
      cancelAnimationFrame(handle);
      stop();
      picture.current?.style.removeProperty("--beat-dot");
    };
  }, [picture, playing, calm, wanted]);
}
