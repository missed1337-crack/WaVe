const SEEN = "wave.welcome.2.2";

/** The word about the release has not been read yet. */
export function newsWaiting(): boolean {
  try {
    return !localStorage.getItem(SEEN);
  } catch {
    return false;
  }
}

export function newsRead(): void {
  try {
    localStorage.setItem(SEEN, "1");
  } catch {
    /* The dialog still closes if storage is unavailable. */
  }
}
