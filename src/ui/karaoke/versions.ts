
import { useLyrics, type Version } from "../ports/lyrics";
import { isRunning, timeWords, useWordTiming } from "../ports/wordTiming";

/** The versions of the words there are to choose from, and whether their timing can be heard more exactly. */
export function useLyricsVersions(): { all: Version[]; active: string | null; improve: (() => void) | null } {
  const all = useLyrics((state) => state.versions);
  const active = useLyrics((state) => state.activeVersion) ?? null;
  const trackId = useLyrics((state) => state.trackId);
  const timing = useWordTiming();
  const rough = active === "whisper-base" && all.find((version) => version.provider === active)?.made === "synced";
  const improve = timing?.enabled && trackId && rough && !isRunning(timing.job, trackId) ? () => void timeWords(trackId, true) : null;
  return { all, active, improve };
}
