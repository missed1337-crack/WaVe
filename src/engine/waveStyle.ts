import type { CatalogPort } from "./adapters";
import type { ContinuationRequest } from "./continuation";
import { fromSnapshot } from "./snapshot";
import type { Track } from "./types";

const WAIT_MS = 15_000;
const LONGEST_SONG_MS = 12 * 60_000;
const ENOUGH = 20;
const RADIO_SONGS = 50;

interface Pool {
  text: string;
  songs: Track[];
  given: Set<string>;
}

function shuffled(songs: Track[]): Track[] {
  const out = [...songs];
  for (let index = out.length - 1; index > 0; index -= 1) {
    const other = Math.floor(Math.random() * (index + 1));
    [out[index], out[other]] = [out[other], out[index]];
  }
  return out;
}

const songsOnly = (tracks: Track[]) => {
  const seen = new Set<string>();
  return tracks.filter((track) => {
    // several playlists hold the same song under other ids
    const name = `${track.title.toLowerCase()}|${track.artists.toLowerCase()}`;
    // an hour-long mix is no song
    if (track.durationMs >= LONGEST_SONG_MS || seen.has(track.id) || seen.has(name)) return false;
    seen.add(track.id).add(name);
    return true;
  });
};

/** The wave in the listener's own words: people's playlists found by them say best what belongs there. */
export function createStyleWave(base: string, catalog: CatalogPort, doFetch: typeof fetch): (text: string, request: ContinuationRequest) => Promise<Track[]> {
  let pool: Pool | null = null;

  const gather = async (text: string, signal: AbortSignal): Promise<Track[]> => {
    const none = () => [] as Track[];
    const lists = songsOnly((await catalog.playlistSongs?.(text, signal).catch(none)) ?? []);
    if (lists.length >= ENOUGH) return lists;
    const soundcloud = async () => {
      const response = await doFetch(`${base}/v1/sc/search?${new URLSearchParams({ q: text, limit: "40" })}`, { signal });
      const body = response.ok ? ((await response.json()) as { items?: unknown[] }) : {};
      return (body.items ?? []).map(fromSnapshot).filter((track): track is Track => track !== null);
    };
    const more = await Promise.all([catalog.searchFiltered(text, "songs", signal).catch(none), soundcloud().catch(none)]);
    return songsOnly([...lists, ...more.flat()]);
  };

  return async (text, request) => {
    const signal = AbortSignal.timeout(WAIT_MS);
    if (pool?.text !== text) {
      const songs = await gather(text, signal);
      if (songs.length === 0) return [];
      pool = { text, songs: shuffled(songs), given: new Set() };
    }
    const mine = pool;
    const recent = new Set(request.recent);
    const left = () => mine.songs.filter((track) => !mine.given.has(track.id) && !recent.has(track.id));
    let next = left();
    if (next.length < request.limit) {
      const seed = mine.songs[Math.floor(Math.random() * mine.songs.length)];
      const radio = seed.id.startsWith("sc:") ? [] : await catalog.radio(seed.id, { limit: RADIO_SONGS }, signal).catch(() => []);
      mine.songs = songsOnly([...mine.songs, ...shuffled(radio)]);
      next = left();
      if (next.length === 0) {
        // everything was played: from the start, in another order
        mine.given.clear();
        mine.songs = shuffled(mine.songs);
        next = left();
      }
    }
    const picks = next.slice(0, request.limit);
    for (const track of picks) mine.given.add(track.id);
    return picks;
  };
}
