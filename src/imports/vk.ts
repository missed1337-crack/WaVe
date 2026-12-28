import { listingOf, type AccountLibrary, type AccountList, type AccountRead, type OnProgress } from "./accounts";
import { ImportError, MAX_ROWS, type ImportRow } from "./types";

interface VkAudio {
  id: number;
  owner_id: number;
  artist?: string;
  title?: string;
  subtitle?: string;
  duration?: number;
  main_artists?: { name?: string }[];
  featured_artists?: { name?: string }[];
  album?: { title?: string };
}

interface VkPlaylist {
  id: number;
  owner_id: number;
  title?: string;
  count?: number;
  access_key?: string;
  original?: { playlist_id: number; owner_id: number; access_key?: string };
}

interface VkPage<T> {
  count?: number;
  items?: T[];
}

const AUDIO_PAGE = 200;
const PLAYLIST_PAGE = 100;
const MAX_PLAYLISTS = 1_000;

const ENTITIES: Record<string, string> = { amp: "&", quot: '"', lt: "<", gt: ">", "#39": "'", "#039": "'", nbsp: " " };
/** VK stores names as they were typed into a web form, entities included. */
const plain = (text = "") => text.replace(/&(amp|quot|lt|gt|nbsp|#0?39);/g, (_, name: string) => ENTITIES[name]).trim();

function artistsOf(audio: VkAudio): string[] {
  const named = [...(audio.main_artists ?? []), ...(audio.featured_artists ?? [])].map((artist) => plain(artist.name)).filter(Boolean);
  if (named.length) return [...new Set(named)];
  const whole = plain(audio.artist);
  if (!whole) return [];
  // the whole name first: a comma may be part of it
  const parts = whole.split(/,|;|\s(?:feat|ft)\.?\s/i).map((part) => part.trim());
  return [...new Set([whole, ...parts])].filter(Boolean);
}

export function vkRow(audio: VkAudio): ImportRow | null {
  const title = plain(audio.title);
  if (!title) return null;
  const subtitle = plain(audio.subtitle);
  const album = plain(audio.album?.title);
  return {
    title: subtitle && !title.includes(subtitle) ? `${title} (${subtitle.replace(/^\((.*)\)$/, "$1")})` : title,
    artists: artistsOf(audio),
    ...(album ? { album } : {}),
    ...(audio.duration ? { durationMs: audio.duration * 1000 } : {}),
  };
}

type Place = Record<string, string | number | undefined>;

/** VK leaves out songs it may not show, so the next page starts after the ones that came and repeats are dropped. */
async function everyAudio(
  read: AccountRead,
  place: Place,
  signal: AbortSignal,
  options: { check?: (total: number) => void; onProgress?: OnProgress } = {},
): Promise<{ rows: ImportRow[]; cut: boolean }> {
  const seen = new Set<string>();
  const rows: ImportRow[] = [];
  let offset = 0;
  for (;;) {
    let page: VkPage<VkAudio>;
    try {
      page = await read<VkPage<VkAudio>>("audio.get", { ...place, count: AUDIO_PAGE, offset }, signal);
    } catch (error) {
      if (signal.aborted || rows.length === 0) throw error;
      return { rows, cut: true };
    }
    const items = page.items ?? [];
    if (offset === 0) options.check?.(page.count ?? items.length);
    for (const audio of items) {
      const key = `${audio.owner_id}_${audio.id}`;
      const row = seen.has(key) ? null : vkRow(audio);
      seen.add(key);
      if (row) rows.push(row);
    }
    options.onProgress?.(rows.length);
    offset += items.length;
    if (items.length === 0 || offset >= (page.count ?? 0) || rows.length > MAX_ROWS) return { rows, cut: false };
  }
}

async function everyPlaylist(read: AccountRead, owner: number, signal: AbortSignal): Promise<VkPlaylist[]> {
  const found = new Map<string, VkPlaylist>();
  let offset = 0;
  while (offset < MAX_PLAYLISTS) {
    const page = await read<VkPage<VkPlaylist>>("audio.getPlaylists", { owner_id: owner, count: PLAYLIST_PAGE, offset }, signal);
    const items = page.items ?? [];
    for (const playlist of items) found.set(`${playlist.owner_id}_${playlist.id}`, playlist);
    offset += items.length;
    if (items.length === 0 || offset >= (page.count ?? 0)) break;
  }
  return [...found.values()];
}

const placeOf = (owner: number, id: number, key?: string): Place => ({ owner_id: owner, playlist_id: id, album_id: id, access_key: key || undefined });

export async function readVk(read: AccountRead, signal: AbortSignal): Promise<AccountLibrary> {
  const [me] = await read<{ id: number; first_name?: string; last_name?: string }[]>("users.get", {}, signal);
  if (!me?.id) throw new ImportError("account_expired");
  const name = [me.first_name, me.last_name].map(plain).filter(Boolean).join(" ") || "VK";
  const music = (await read<VkPage<VkAudio>>("audio.get", { owner_id: me.id, count: 1, offset: 0 }, signal)).count ?? 0;
  const playlists = await everyPlaylist(read, me.id, signal);

  const likes: AccountList = {
    id: "likes",
    kind: "likes",
    title: "",
    count: music,
    read: async (stop, onProgress) => {
      const { rows, cut } = await everyAudio(read, { owner_id: me.id }, stop, { onProgress });
      return listingOf("vk", { label: name, likesOf: name }, rows, cut);
    },
  };
  const others = playlists.map((playlist): AccountList => {
    const title = plain(playlist.title);
    return {
      id: `${playlist.owner_id}_${playlist.id}`,
      kind: "playlist",
      title,
      ...(playlist.count === undefined ? {} : { count: playlist.count }),
      read: async (stop, onProgress) => {
        // an answer with the size of the whole music page is not this playlist
        const check = (total: number) => {
          if (playlist.count !== undefined && total !== playlist.count && total === music) throw new ImportError("source_changed");
        };
        const places = [placeOf(playlist.owner_id, playlist.id, playlist.access_key)];
        const { original } = playlist;
        // a playlist taken from someone else is kept under its first owner
        if (original) places.push(placeOf(original.owner_id, original.playlist_id, original.access_key));
        let failure: unknown = new ImportError("empty");
        for (const place of places) {
          try {
            const { rows, cut } = await everyAudio(read, place, stop, { check, onProgress });
            if (rows.length) return listingOf("vk", { label: title }, rows, cut);
          } catch (error) {
            if (stop.aborted || (error instanceof ImportError && ["account_expired", "account_captcha", "network"].includes(error.code))) throw error;
            failure = error;
          }
        }
        throw failure;
      },
    };
  });
  return { service: "vk", name, lists: [likes, ...others].filter((list) => list.count !== 0) };
}
