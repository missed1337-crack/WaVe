import { createStore } from "zustand/vanilla";
import { offlineMode } from "@/engine/offlineMode";
import { coreRequest } from "../core/request";
import { notifyLibraryChanged } from "./changes";

export interface SyncStatus {
  account: {
    url: string;
    user: string;
    avatar: string | null;
    admin: boolean;
    /** `plus` or `pro`, given by the administrator; a core from before the plans says nothing. */
    plan?: string | null;
    planUntil?: number | null;
    /** Whether listening goes to the server; null until the user answered. */
    sharePlays: boolean | null;
    /** What this device played before the answer was added as well. */
    sharePast?: boolean;
  } | null;
  running: boolean;
  lastSyncAt: number | null;
  lastError: "signed_out" | "banned" | "unreachable" | "full" | "failed" | null;
  /** Grows each time the server changed the library here. */
  changes: number;
}

export interface SyncSignIn {
  url: string;
  user: string;
  password: string;
  create: boolean;
}

export interface SyncAdminUser {
  id: number;
  name: string;
  records: number;
  likes: number;
  playlists: number;
  plays: number;
  listenedMs: number;
  lastPlayAt: number | null;
  createdAt: number;
  /** Since when the account is closed; a server from before the bans says nothing. */
  bannedAt?: number | null;
  admin?: boolean;
  plan?: { tier: string; until: number | null } | null;
  lastSeenAt: number | null;
}

export interface SyncAdminOverview {
  totalUsers: number;
  totalRecords: number;
  totalPlays: number;
  totalListenedMs: number;
  users: SyncAdminUser[];
}

export interface SyncAdminTop {
  title: string;
  artist: string;
  plays: number;
  listenedMs: number;
}

export interface SyncAdminDetails {
  user: SyncAdminUser;
  weekPlays: number;
  weekListenedMs: number;
  recent: { track: string; title: string; artist: string; startedAt: number; playedMs: number }[];
  topTracks: SyncAdminTop[];
  topArtists: SyncAdminTop[];
  added: { title: string; artist: string; playlist: string | null; at: number }[];
  playlists: { title: string; songs: number }[];
}

export const IDLE_LOOK_MS = 5_000;
export const BUSY_LOOK_MS = 1_500;

export const syncStatus = createStore<{ status: SyncStatus | null }>(() => ({ status: null }));

function take(next: SyncStatus): SyncStatus {
  const before = syncStatus.getState().status;
  syncStatus.setState({ status: next });
  // a restarted core counts from zero again: any difference means there is something to read
  if (next.changes !== (before?.changes ?? 0)) notifyLibraryChanged();
  return next;
}

export const readSync = async (): Promise<SyncStatus> => take(await coreRequest<SyncStatus>("GET", "/v1/sync/status"));
export async function signInToSync(form: SyncSignIn): Promise<SyncStatus> {
  const status = take(await coreRequest<SyncStatus>("PUT", "/v1/sync/account", form));
  look(BUSY_LOOK_MS);
  return status;
}
export const signOutOfSync = async (): Promise<SyncStatus> => take(await coreRequest<SyncStatus>("DELETE", "/v1/sync/account"));

export const renameAccount = async (user: string): Promise<SyncStatus> => take(await coreRequest<SyncStatus>("PUT", "/v1/sync/name", { user }));
export const changeSyncPassword = (current: string, password: string): Promise<void> => coreRequest("PUT", "/v1/sync/password", { current, password });
export const putAvatar = async (image: Blob): Promise<SyncStatus> => take(await coreRequest<SyncStatus>("PUT", "/v1/sync/avatar", image));
export const removeAvatar = async (): Promise<SyncStatus> => take(await coreRequest<SyncStatus>("DELETE", "/v1/sync/avatar"));

export const releaseVersion = (url: string): Promise<{version: string}> => coreRequest("POST", "/v1/sync/release", url);

export const readAdminOverview = (): Promise<SyncAdminOverview> => coreRequest("GET", "/v1/sync/admin");
export const readAdminDetails = (id: number): Promise<SyncAdminDetails> => coreRequest("GET", `/v1/sync/admin/${id}`);
export const banUser = (id: number, banned: boolean): Promise<void> => coreRequest("PUT", `/v1/sync/admin/${id}/ban`, { banned });
/** No tier takes the plan away; no days give it without an end. */
export const grantPlan = (id: number, tier: string | null, days: number | null): Promise<void> => coreRequest("PUT", `/v1/sync/admin/${id}/plan`, { tier, days });
export const deleteUser = (id: number): Promise<void> => coreRequest("DELETE", `/v1/sync/admin/${id}`);
export const sharePlays = async (share: boolean, past = false): Promise<SyncStatus> =>
  take(await coreRequest<SyncStatus>("PUT", "/v1/sync/plays", past ? { share, past } : { share }));

export async function syncNow(): Promise<void> {
  await coreRequest("POST", "/v1/sync/now");
  look(BUSY_LOOK_MS / 3);
}

let timer: ReturnType<typeof setTimeout> | undefined;

function look(after: number): void {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const again = () => look(syncStatus.getState().status?.running ? BUSY_LOOK_MS : IDLE_LOOK_MS);
    if (document.visibilityState === "hidden") return again();
    readSync().then(again, again);
  }, after);
}

/** The core syncs by itself; the page only follows it, and asks for a round when the user comes back to the app. */
export function startSync(): () => void {
  const pause = () => void coreRequest("POST", "/v1/sync/pause", { paused: offlineMode.isOn() }).catch(() => undefined);
  if (offlineMode.isOn()) pause();
  const stop = offlineMode.subscribe(pause);
  let asked = Date.now();
  const back = () => {
    if (document.visibilityState === "hidden" || offlineMode.isOn() || !syncStatus.getState().status?.account || Date.now() - asked < IDLE_LOOK_MS) return;
    asked = Date.now();
    syncNow().catch(() => undefined);
  };
  document.addEventListener("visibilitychange", back);
  window.addEventListener("focus", back);
  look(BUSY_LOOK_MS);
  return () => {
    clearTimeout(timer);
    stop();
    document.removeEventListener("visibilitychange", back);
    window.removeEventListener("focus", back);
  };
}
