import type { MouseEvent } from "react";

/** A chosen word of a row that runs off the screen comes to the middle of it. */
export function reveal(event: MouseEvent<HTMLElement>): void {
  const word = event.target instanceof Element ? event.target.closest("button") : null;
  word?.scrollIntoView?.({ behavior: "smooth", block: "nearest", inline: "center" });
}
