/** The one song of the first page: the big window, the small player and the equalizer all speak of it. */
import { useSyncExternalStore, type ComponentType } from "react";
import { playerStarted } from "../started";

export interface SongState {
  /** "live" once the player under the page has it. */
  step: "waiting" | "starting" | "failed" | "live";
  title: string;
  artist: string;
  cover: string;
  /** Two colours of the cover. */
  colours: [string, string];
  playing: boolean;
  /** Asked to play, but nothing sounds yet. */
  loading: boolean;
  positionMs: number;
  durationMs: number;
  lines: string[];
  line: number | null;
  /** What the equalizer is set to here, in decibels; null leaves the player's own. */
  gains: number[] | null;
}

let state: SongState = {
  step: "waiting",
  title: "Случайно Наступил На Шприц",
  artist: "VILLIAN",
  // shown from where the artist put it; the page keeps no copy
  cover: "https://i1.sndcdn.com/artworks-J7ag3fh9YaznaG24-QlcOqA-t500x500.jpg",
  colours: ["#6b5a4a", "#d9d2c6"],
  playing: false,
  loading: false,
  positionMs: 0,
  durationMs: 0,
  lines: [],
  line: null,
  gains: null,
};

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const readSong = (): SongState => state;
export const useSong = (): SongState => useSyncExternalStore(subscribe, readSong);
export function writeSong(change: Partial<SongState>): void {
  state = { ...state, ...change };
  for (const listener of listeners) listener();
}

interface Live {
  LiveSong: ComponentType;
  toggle(): void;
  seek(ms: number): void;
  shape(gains: number[] | null): void;
}
let live: Live | null = null;
let door: () => Promise<void> = () => Promise.reject(new Error("no door"));
export const openThrough = (enter: () => Promise<void>): void => {
  door = enter;
};
/** The part of the page that listens to the player; there is none before the first press. */
export const livePart = (): ComponentType | null => live?.LiveSong ?? null;

export async function toggleSong(): Promise<void> {
  if (live) return live.toggle();
  if (state.step === "starting") return;
  writeSong({ step: "starting", loading: true });
  try {
    const [found] = await Promise.all([import("./live"), door()]);
    const [song] = await Promise.all([found.findSong(), playerStarted]);
    found.playSong(song);
    live = found;
    if (state.gains) found.shape(state.gains);
    writeSong({ step: "live" });
  } catch {
    writeSong({ step: "failed", loading: false });
  }
}

export function seekSong(ms: number): void {
  if (!live) return;
  const to = Math.max(0, Math.min(state.durationMs, ms));
  writeSong({ positionMs: to });
  live.seek(to);
}

export function shapeSong(gains: number[] | null): void {
  writeSong({ gains });
  live?.shape(gains);
}
