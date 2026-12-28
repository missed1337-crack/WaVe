import { useSyncExternalStore } from "react";

const KEY = "nuvo.karaoke.textHidden";

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

let hidden = read();
const listeners = new Set<() => void>();

/** On a computer the lyrics may step aside and leave the cover with its controls in the middle. */
export function hideLyrics(next: boolean): void {
  hidden = next;
  try {
    localStorage.setItem(KEY, next ? "1" : "0");
  } catch {
    // storage blocked: the choice lasts this session
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useLyricsHidden(): boolean {
  return useSyncExternalStore(subscribe, () => hidden);
}
