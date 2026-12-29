import { useEffect, useState } from "react";
import { getYoutube } from "@/youtubeBoot";

const LOOK_MS = 15_000;
const YOUTUBE_ID = /^[\w-]{11}$/;
const found = new Map<string, string>();

/** The song's picture, looked up when the library has none: another device may have sent the song by its name alone. */
export function useFoundCover(id: string | undefined, coverUrl: string | null | undefined): string {
  const [, setRound] = useState(0);
  const missing = !coverUrl && id !== undefined && YOUTUBE_ID.test(id) && !found.has(id);
  useEffect(() => {
    if (!missing || id === undefined) return;
    let wanted = true;
    void (async () => {
      const url = (await getYoutube().catalog.track(id, AbortSignal.timeout(LOOK_MS))).cover?.url;
      if (url) found.set(id, url);
      if (url && wanted) setRound((round) => round + 1);
    })().catch(() => undefined);
    return () => {
      wanted = false;
    };
  }, [missing, id]);
  return coverUrl || (id === undefined ? "" : (found.get(id) ?? ""));
}
