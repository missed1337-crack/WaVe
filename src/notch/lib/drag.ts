import { useRef, type PointerEvent } from "react";

interface Drag {
  /** Where the pointer is along the track, 0 at its left end and 1 at its right. */
  onDrag(share: number): void;
  /** The last place, or null when the drag was called off. */
  onEnd(share: number | null): void;
}

/** A track that is pressed anywhere and dragged; the pointer may leave it, and the window, until it is let go. */
export function useDrag({ onDrag, onEnd }: Drag) {
  const dragging = useRef(false);
  const shareAt = (event: PointerEvent<HTMLElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    return width > 0 ? Math.min(1, Math.max(0, (event.clientX - left) / width)) : 0;
  };
  const end = (event: PointerEvent<HTMLElement>, kept: boolean) => {
    if (!dragging.current) return;
    dragging.current = false;
    onEnd(kept ? shareAt(event) : null);
  };
  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      dragging.current = true;
      onDrag(shareAt(event));
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (dragging.current) onDrag(shareAt(event));
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => end(event, true),
    onPointerCancel: (event: PointerEvent<HTMLElement>) => end(event, false),
    onLostPointerCapture: (event: PointerEvent<HTMLElement>) => end(event, false),
  };
}
