import { listingOf, type AccountLibrary, type AccountList, type AccountRead } from "./accounts";
import { ImportError, MAX_LABEL_CHARS, MAX_ROWS, type ImportRow } from "./types";
import { rowOf } from "./yandex";

interface YaPlaylist {
  uid?: number;
  kind?: number;
  title?: string;
  trackCount?: number;
}

interface YaItem {
  id?: number | string;
  track?: unknown;
}

/** The playlist Yandex Music keeps the liked songs in. */
const LIKES_KIND = 3;
const TRACKS_PER_CALL = 100;
const TRACK_ID = /^[\w-]{1,40}$/;

const known = (playlist: YaPlaylist | undefined): playlist is YaPlaylist & { uid: number; kind: number } => !!playlist?.uid && !!playlist.kind;
const isGone = (error: unknown) => error instanceof ImportError && error.code === "gone";

/** Someone who never made a playlist is refused the list of them; the liked songs may be there all the same. */
async function orNone<T>(asked: Promise<T[]>): Promise<T[]> {
  try {
    const found = await asked;
    return Array.isArray(found) ? found : [];
  } catch (error) {
    if (isGone(error)) return [];
    throw error;
  }
}

async function rowsOf(
  read: AccountRead,
  owner: number,
  kind: number,
  signal: AbortSignal,
  onProgress: (count: number) => void,
): Promise<{ rows: ImportRow[]; cut: boolean }> {
  const playlist = await read<{ tracks?: YaItem[] }>(`users/${owner}/playlists/${kind}`, { richTracks: "false" }, signal);
  // one song over the limit is enough to say that the list was longer
  const items = (playlist.tracks ?? []).slice(0, MAX_ROWS + 1);
  const rows: ImportRow[] = [];
  for (let at = 0; at < items.length; at += TRACKS_PER_CALL) {
    const batch = items.slice(at, at + TRACKS_PER_CALL);
    const asked = batch
      .filter((item) => !item.track)
      .map((item) => String(item.id ?? ""))
      .filter((id) => TRACK_ID.test(id));
    const found = new Map<string, unknown>();
    if (asked.length) {
      try {
        const tracks = await read<{ id?: number | string }[]>("tracks", { trackIds: asked.join(",") }, signal);
        for (const track of Array.isArray(tracks) ? tracks : []) found.set(String(track.id), track);
      } catch (error) {
        if (signal.aborted || rows.length === 0) throw error;
        return { rows, cut: true };
      }
    }
    for (const item of batch) {
      const row = rowOf(item.track ?? found.get(String(item.id)));
      if (row) rows.push(row);
    }
    onProgress(rows.length);
  }
  return { rows, cut: false };
}

export async function readYandex(read: AccountRead, signal: AbortSignal): Promise<AccountLibrary> {
  const me = await read<{ uid?: number; login?: string; publicName?: string }>("account/about", {}, signal);
  if (!me.uid) throw new ImportError("account_expired");
  const user = me.uid;
  const name = me.publicName?.trim() || me.login?.trim() || "Яндекс Музыка";
  const own = await orNone(read<YaPlaylist[]>(`users/${user}/playlists/list`, {}, signal));
  const liked = await orNone(read<{ playlist?: YaPlaylist }[]>(`users/${user}/likes/playlists`, {}, signal));

  const playlists = new Map<string, YaPlaylist & { uid: number; kind: number }>();
  let likesCount: number | undefined;
  for (const playlist of [...own, ...liked.map((like) => like.playlist)]) {
    if (!known(playlist)) continue;
    if (playlist.uid === user && playlist.kind === LIKES_KIND) likesCount = playlist.trackCount;
    else playlists.set(`${playlist.uid}_${playlist.kind}`, playlist);
  }

  const likes: AccountList = {
    id: "likes",
    kind: "likes",
    title: "",
    ...(likesCount === undefined ? {} : { count: likesCount }),
    read: async (stop, onProgress) => {
      const { rows, cut } = await rowsOf(read, user, LIKES_KIND, stop, onProgress);
      return listingOf("yandex-music", { label: name, likesOf: name }, rows, cut);
    },
  };
  const others = [...playlists].map(([id, playlist]): AccountList => {
    const title = (playlist.title?.trim() ?? "").slice(0, MAX_LABEL_CHARS);
    return {
      id,
      kind: "playlist",
      title,
      ...(playlist.trackCount === undefined ? {} : { count: playlist.trackCount }),
      read: async (stop, onProgress) => {
        const { rows, cut } = await rowsOf(read, playlist.uid, playlist.kind, stop, onProgress);
        return listingOf("yandex-music", { label: title }, rows, cut);
      },
    };
  });
  return { service: "yandex", name, lists: [likes, ...others].filter((list) => list.count !== 0) };
}
