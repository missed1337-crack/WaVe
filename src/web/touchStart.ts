/** Safari lets sound start only inside a touch, and a song is found after it: the first touch frees both players and the mixer. */
export function freeSoundOnTouch(elements: readonly HTMLMediaElement[], context: () => AudioContext | null): void {
  const held = new Set(elements);
  const wake = () => {
    const mixer = context();
    if (mixer && mixer.state !== "running" && mixer.state !== "closed") void mixer.resume().catch(() => undefined);
  };
  const touched = () => {
    wake();
    for (const element of held) {
      held.delete(element);
      if (!element.paused) continue;
      if (!element.src) element.load();
      else {
        void element.play().catch(() => undefined);
        element.pause();
      }
    }
  };
  for (const type of ["touchend", "click", "keydown"] as const) document.addEventListener(type, touched, { capture: true, passive: true });
  // A call or another app holds the mixer; it goes on when the page is looked at again
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && elements.some((element) => !element.paused)) wake();
  });
}
