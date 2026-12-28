import { listingOf, type AccountLibrary, type AccountList, type AccountRead } from "./accounts";
import type { ImportsDaemon } from "./core";
import { ImportError, MAX_ROWS, type ImportRow } from "./types";

type RowsDaemon = Pick<ImportsDaemon, "soundcloudRows">;

interface ScSet {
  id: number;
  title?: string;
  track_count?: number;
  artwork_url?: string | null;
}

interface ScPage {
  collection?: Record<string, unknown>[];
  next_href?: string | null;
}

const LIKES_PAGE = 100;
const SETS_PAGE = 50;
const MAX_PAGES = 400;
/** The daemon takes up to 1,000 records at once. */
const RECORDS = 500;

/** SoundCloud names the next page by its whole address; only its query is taken from there. */
function nextParams(next: string | null | undefined): Record<string, string> | null {
  if (!next || !URL.canParse(next)) return null;
  const params = Object.fromEntries(new URL(next).searchParams);
  delete params.client_id;
  return params;
}

async function eachPage(
  read: AccountRead,
  path: string,
  limit: number,
  signal: AbortSignal,
  take: (items: Record<string, unknown>[]) => Promise<boolean> | boolean,
): Promise<{ cut: boolean }> {
  let params: Record<string, string> | null = { limit: String(limit), linked_partitioning: "1" };
  for (let page = 0; params && page < MAX_PAGES; page += 1) {
    let answer: ScPage;
    try {
      answer = await read<ScPage>(path, params, signal);
    } catch (error) {
      if (signal.aborted || page === 0) throw error;
      return { cut: true };
    }
    const items = answer.collection ?? [];
    const more = await take(items);
    params = more && items.length > 0 ? nextParams(answer.next_href) : null;
  }
  return { cut: false };
}

async function setsAt(read: AccountRead, path: string, signal: AbortSignal): Promise<ScSet[]> {
  const sets: ScSet[] = [];
  await eachPage(read, path, SETS_PAGE, signal, (items) => {
    for (const item of items) {
      const set = (item.playlist ?? (item.kind === "playlist" ? item : null)) as ScSet | null;
      if (set?.id) sets.push(set);
    }
    return true;
  });
  return sets;
}

async function everySet(read: AccountRead, user: number, signal: AbortSignal): Promise<ScSet[]> {
  let found: ScSet[];
  try {
    found = await setsAt(read, `users/${user}/playlists/liked_and_owned`, signal);
  } catch (error) {
    if (signal.aborted || (error instanceof ImportError && error.code === "account_expired")) throw error;
    found = [...(await setsAt(read, `users/${user}/playlists_without_albums`, signal)), ...(await setsAt(read, `users/${user}/playlist_likes`, signal))];
  }
  return [...new Map(found.map((set) => [set.id, set])).values()];
}

async function rowsOf(daemon: RowsDaemon, records: unknown[], artwork: string | undefined, signal: AbortSignal): Promise<ImportRow[]> {
  const rows: ImportRow[] = [];
  for (let at = 0; at < records.length; at += RECORDS) rows.push(...(await daemon.soundcloudRows(records.slice(at, at + RECORDS), artwork, signal)));
  return rows;
}

export async function readSoundcloud(read: AccountRead, daemon: RowsDaemon, signal: AbortSignal): Promise<AccountLibrary> {
  const me = await read<{ id?: number; username?: string; likes_count?: number }>("me", {}, signal);
  if (!me.id) throw new ImportError("account_expired");
  const user = me.id;
  const name = me.username?.trim() || "SoundCloud";
  const sets = await everySet(read, user, signal);

  const likes: AccountList = {
    id: "likes",
    kind: "likes",
    title: "",
    ...(me.likes_count === undefined ? {} : { count: me.likes_count }),
    read: async (stop, onProgress) => {
      const rows: ImportRow[] = [];
      const { cut } = await eachPage(read, `users/${user}/track_likes`, LIKES_PAGE, stop, async (items) => {
        rows.push(...(await rowsOf(daemon, items.map((item) => item.track).filter(Boolean), undefined, stop)));
        onProgress(rows.length);
        return rows.length <= MAX_ROWS;
      });
      return listingOf("soundcloud", { label: name, likesOf: name }, rows, cut);
    },
  };
  const others = sets.map((set): AccountList => {
    const title = set.title?.trim() ?? "";
    return {
      id: String(set.id),
      kind: "playlist",
      title,
      ...(set.track_count === undefined ? {} : { count: set.track_count }),
      ...(set.artwork_url ? { cover: set.artwork_url } : {}),
      read: async (stop, onProgress) => {
        const full = await read<{ tracks?: unknown[] }>(`playlists/${set.id}`, { representation: "full" }, stop);
        const rows = await rowsOf(daemon, full.tracks ?? [], set.artwork_url ?? undefined, stop);
        onProgress(rows.length);
        return listingOf("soundcloud", { label: title }, rows, false);
      },
    };
  });
  return { service: "soundcloud", name, lists: [likes, ...others].filter((list) => list.count !== 0) };
}
