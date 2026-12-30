import type { AccountService } from "@/accounts/pageScript";
import { createAccountRead, type AccountLibrary, type AccountList, type AccountShell } from "./accounts";
import { listByDaemon, throttle, PROGRESS_EVERY_MS } from "./flow";
import type { ImportsDaemon } from "./core";
import type { Sleep } from "./http";
import { readSoundcloud } from "./soundcloudAccount";
import { ImportError, type ImportSummary, type ImportTarget, type Listing } from "./types";
import { readVk } from "./vk";
import { readYandex } from "./yandexAccount";

export interface TransferPorts {
  /** Null where there is no sign-in window. Answers null when the user shut it. */
  signIn: ((service: AccountService, signal: AbortSignal, onSignedIn: () => void) => Promise<AccountLibrary | null>) | null;
  profile(name: string, signal: AbortSignal): Promise<AccountLibrary>;
  signOut(service: AccountService): Promise<void>;
  /** The lists are read; the page behind them is no longer needed. */
  release(service: AccountService): void;
}

type TransferDaemon = Pick<ImportsDaemon, "soundcloudRows" | "soundcloudProfile" | "soundcloudListing">;

async function publicProfile(daemon: TransferDaemon, input: string, signal: AbortSignal): Promise<AccountLibrary> {
  const name = input.trim();
  if (!name) throw new ImportError("missing_name");
  const profile = await listByDaemon(() => daemon.soundcloudProfile(name, signal));
  const listAt = (url: string) => async (stop: AbortSignal, onProgress: (count: number) => void) => {
    const listing = await listByDaemon(() => daemon.soundcloudListing(url, stop));
    if (listing.rows.length === 0) throw new ImportError("empty");
    onProgress(listing.rows.length);
    return listing;
  };
  const lists: AccountList[] = [
    { id: "likes", kind: "likes", title: "", ...(profile.likes == null ? {} : { count: profile.likes }), read: listAt(profile.likesUrl) },
    ...profile.lists.map(
      (list): AccountList => ({
        id: list.url,
        kind: "playlist",
        title: list.title,
        ...(list.count == null ? {} : { count: list.count }),
        ...(list.cover ? { cover: list.cover } : {}),
        read: listAt(list.url),
      }),
    ),
  ];
  return { service: "soundcloud", name: profile.name, lists: lists.filter((list) => list.count !== 0) };
}

export function createTransfer(daemon: TransferDaemon, shell: AccountShell | undefined, sleep?: Sleep): TransferPorts {
  return {
    signIn: shell
      ? async (service, signal, onSignedIn) => {
          const stop = () => void shell.accountClose(service).catch(() => {});
          signal.addEventListener("abort", stop, { once: true });
          try {
            const opened = await shell.accountOpen(service);
            signal.throwIfAborted();
            if (opened !== "signed-in") return null;
            onSignedIn();
            const read = createAccountRead(shell, service, sleep);
            switch (service) {
              case "vk":
                return await readVk(read, signal);
              case "yandex":
                return await readYandex(read, signal);
              case "soundcloud":
                return await readSoundcloud(read, daemon, signal);
            }
          } finally {
            signal.removeEventListener("abort", stop);
          }
        }
      : null,
    profile: (name, signal) => publicProfile(daemon, name, signal),
    signOut: async (service) => shell?.accountForget(service),
    release: (service) => void shell?.accountClose(service).catch(() => {}),
  };
}

export interface MoveProgress {
  /** The list being read, counted from 1. */
  at: number;
  of: number;
  list: AccountList;
  songs: number;
}

export interface MoveResult {
  summaries: ImportSummary[];
  failed: { list: AccountList; error: unknown }[];
}

/** Without a way on, every list after this one would fail the same way. */
const ENDS_ALL = new Set(["account_expired", "account_captcha", "region_blocked", "locked"]);

export async function moveLists(
  lists: readonly AccountList[],
  targetOf: (list: AccountList) => ImportTarget | undefined,
  post: (listing: Listing, target?: ImportTarget) => Promise<ImportSummary[]>,
  signal: AbortSignal,
  onProgress: (progress: MoveProgress) => void,
): Promise<MoveResult> {
  const result: MoveResult = { summaries: [], failed: [] };
  for (const [index, list] of lists.entries()) {
    const show = (songs: number) => onProgress({ at: index + 1, of: lists.length, list, songs });
    show(0);
    try {
      const listing = await list.read(signal, throttle(show, PROGRESS_EVERY_MS));
      signal.throwIfAborted();
      result.summaries.push(...(await post(listing, targetOf(list))));
    } catch (error) {
      if (signal.aborted) return result;
      result.failed.push({ list, error });
      if (error instanceof ImportError && ENDS_ALL.has(error.code)) {
        result.failed.push(...lists.slice(index + 1).map((rest) => ({ list: rest, error })));
        return result;
      }
    }
  }
  return result;
}
