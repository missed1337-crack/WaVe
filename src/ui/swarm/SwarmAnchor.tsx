import { useEffect, useRef, type JSX } from "react";
import { placeAnchor, type Shape } from "./swarmStore";

/** An empty place on the page where the swarm gathers into a shape. */
export function SwarmAnchor({ shape, rank = 0, className }: { shape: Shape; rank?: number; className?: string }): JSX.Element {
  const place = useRef<HTMLSpanElement>(null);
  const held = useRef<ReturnType<typeof placeAnchor> | null>(null);
  const first = useRef(shape);
  const key = JSON.stringify(shape);
  useEffect(() => {
    if (!place.current) return;
    const anchor = placeAnchor(place.current, first.current, rank);
    held.current = anchor;
    return () => {
      held.current = null;
      anchor.leave();
    };
  }, [rank]);
  useEffect(() => {
    const next = JSON.parse(key) as Shape;
    if (first.current === next) return;
    held.current?.change(next);
  }, [key]);
  return <span ref={place} className={className} data-swarm={shape.kind} aria-hidden="true" />;
}
