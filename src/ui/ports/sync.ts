import { useStore } from "zustand";
import { CORE_BASE_URL } from "@/data/core/request";
import {
  changeSyncPassword,
  putAvatar,
  readSync,
  removeAvatar,
  renameAccount,
  signInToSync,
  signOutOfSync,
  syncStatus,
  releaseVersion,
  banUser,
  deleteUser,
  grantPlan,
  readAdminDetails,
  readAdminOverview,
  sharePlays,
  type SyncAdminDetails,
  type SyncAdminOverview,
  type SyncStatus,
} from "@/data/library/sync";
import { CoreError } from "@/imports/core";
import { pickPicture, squarePicture } from "./playlistTools";

export { syncNow } from "@/data/library/sync";
export { banUser, deleteUser, grantPlan, releaseVersion, changeSyncPassword, readAdminDetails, readAdminOverview, readSync, renameAccount, sharePlays, signInToSync, signOutOfSync };
export { pickPicture as pickAccountPicture, removeAvatar as removeAccountPicture };
export type { SyncAdminDetails, SyncAdminOverview, SyncStatus };

export const MIN_PASSWORD = 8;

export const useSync = (): SyncStatus | null => useStore(syncStatus, (state) => state.status);

export const avatarUrl = (account: NonNullable<SyncStatus["account"]>): string | null =>
  account.avatar ? `${CORE_BASE_URL}/v1/sync/avatar?v=${encodeURIComponent(account.avatar)}` : null;

export async function setAccountPicture(file: Blob): Promise<void> {
  const image = await squarePicture(file).catch(() => null);
  if (!image) throw new CoreError(400, "SYNC_PICTURE");
  await putAvatar(image);
}

/** The one server this build is made for (VITE_NUVO_SYNC_SERVER in .env.local), or "". */
export const ownServer = (): string => import.meta.env.VITE_NUVO_SYNC_SERVER?.trim() ?? "";
const bare = (url: string): string =>
  url
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "")
    .toLowerCase();
export const isOwnServer = (url: string): boolean => ownServer() !== "" && bare(url) === bare(ownServer());

export const WRONG_PASSWORD_KEY = "settings.sync.error.wrong_password";
const ERRORS: Record<string, string> = {
  SYNC_WRONG_PASSWORD: WRONG_PASSWORD_KEY,
  SYNC_BANNED: "settings.sync.error.banned",
  SYNC_TAKEN: "settings.sync.error.taken",
  SYNC_OUTDATED: "settings.sync.error.outdated",
  SYNC_SIGNED_OUT: "settings.sync.state.signed_out",
  SYNC_PICTURE: "settings.sync.error.picture",
  SYNC_CLOSED: "settings.sync.error.closed",
  SYNC_SLOW_DOWN: "settings.sync.error.slow_down",
  SYNC_INVALID: "settings.sync.error.invalid",
  SYNC_BAD_ADDRESS: "settings.sync.error.bad_address",
  SYNC_NEEDS_HTTPS: "settings.sync.error.needs_https",
  SYNC_NOT_A_SERVER: "settings.sync.error.not_a_server",
  SYNC_FAILED: "settings.sync.error.failed",
};
export const UNREACHABLE_KEY = "settings.sync.error.unreachable";

export const syncErrorKey = (error: unknown): string => (error instanceof CoreError ? ERRORS[error.code] : undefined) ?? UNREACHABLE_KEY;
