import type { Shape } from "@/ui/swarm/swarmStore";

/** A part of the page the swarm flies to once it is the one being read. */
export interface Place {
  element: HTMLElement;
  shape: Shape;
  /** The second colour of the grains there. */
  tint: readonly number[];
}

interface Span {
  top: number;
  height: number;
}

/** Another part has to be seen this much better before the swarm leaves, or it would fly to and fro at the border. */
const LEAD = 0.14;
const LEAST = 0.2;

/** How much of the screen a part takes, or of itself when it is smaller than the screen. */
export const shareSeen = ({ top, height }: Span, screen: number): number =>
  Math.max(0, Math.min(top + height, screen) - Math.max(top, 0)) / Math.max(1, Math.min(height, screen));

/** The place to be at: the one seen best, and the one the swarm is at already unless another is clearly better. */
export function bestPlace(spans: readonly Span[], screen: number, current: number): number {
  let best = -1;
  let most = LEAST;
  spans.forEach((span, index) => {
    const share = shareSeen(span, screen) + (index === current ? LEAD : 0);
    if (share > most) [best, most] = [index, share];
  });
  return best;
}

export const places = new Set<Place>();
