import { useEffect } from "react";
import { create } from "zustand";
import { CORE_BASE_URL } from "@/engine/boot";
import { createLocalClient } from "@/local/client";
import { onWeb } from "./platform";

export type SongSave = "saved" | "waiting" | "failed";

const client = createLocalClient(CORE_BASE_URL);
const LOOK_MS = 1500;

const useStore = create<{ byId: ReadonlyMap<string, SongSave> }>(() => ({ byId: new Map() }));

let watchers = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let asked = 0;

/** Reads which songs are downloaded, and keeps reading while some are on their way. */
export async function refreshSavedSongs(): Promise<void> {
  if (watchers === 0) return;
  clearTimeout(timer);
  const ask = ++asked;
  // a browser keeps its files to itself, so there the finished saves count
  const found = await client.savedSongs(onWeb).catch(() => null);
  if (!found || ask !== asked) return;
  const byId = new Map<string, SongSave>();
  for (const id of found.failed) byId.set(id, "failed");
  for (const id of found.saved) byId.set(id, "saved");
  for (const id of found.waiting) byId.set(id, "waiting");
  const before = useStore.getState().byId;
  if (byId.size !== before.size || [...byId].some(([id, state]) => before.get(id) !== state)) useStore.setState({ byId });
  if (found.waiting.length > 0 && watchers > 0) timer = setTimeout(() => void refreshSavedSongs(), LOOK_MS);
}

/** Keeps the marks fresh while the screen that shows them is open. */
export function useSavedSongsWatch(): void {
  useEffect(() => {
    watchers += 1;
    const look = () => void refreshSavedSongs();
    look();
    // files can be deleted in another window
    window.addEventListener("focus", look);
    return () => {
      watchers -= 1;
      window.removeEventListener("focus", look);
      if (watchers === 0) clearTimeout(timer);
    };
  }, []);
}

export function useSongSave(id: string): SongSave | undefined {
  return useStore((state) => state.byId.get(id));
}

/** How many songs of a list are downloaded. */
export function useSavedCount(ids: readonly string[]): number {
  return useStore((state) => ids.reduce((sum, id) => (state.byId.get(id) === "saved" ? sum + 1 : sum), 0));
}
