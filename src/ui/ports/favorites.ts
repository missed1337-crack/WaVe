import { useEffect } from "react";
import { create } from "zustand";
import { coreRequest } from "@/data/core/request";
import { syncStatus } from "@/data/library/sync";
import { getYoutube } from "@/youtubeBoot";
import { recsChanged, seedFavorites, type FavoritePick } from "./recs";

export interface FavoriteArtist {
  id: string;
  title: string;
  cover: string;
}

interface Favorites {
  /** Null until they were read. */
  artists: FavoriteArtist[] | null;
  updatedAt: number | null;
}

const useStore = create<Favorites>(() => ({ artists: null, updatedAt: null }));

const PICTURES_MS = 15_000;

/** A list from before the pictures were kept, or from a search that gave none: they are looked up to be shown. */
async function addPictures(artists: readonly FavoriteArtist[], updatedAt: number | null): Promise<void> {
  const signal = AbortSignal.timeout(PICTURES_MS);
  await Promise.all(
    artists
      .filter((artist) => !artist.cover)
      .map(async ({ id }) => {
        const cover = (await getYoutube().catalog.artistImage(id, signal))?.url;
        if (!cover || useStore.getState().updatedAt !== updatedAt) return;
        useStore.setState((state) => ({ artists: state.artists?.map((artist) => (artist.id === id ? { ...artist, cover } : artist)) ?? null }));
      }),
  ).catch(() => undefined);
}

async function load(): Promise<void> {
  const next = await coreRequest<{ artists: FavoriteArtist[]; updatedAt: number | null }>("GET", "/v1/recs/starters").catch(() => null);
  if (!next || !Array.isArray(next.artists)) return;
  const before = useStore.getState();
  // nothing new, and the pictures found meanwhile stay
  if (before.artists !== null && before.updatedAt === next.updatedAt) return;
  useStore.setState({ artists: next.artists, updatedAt: next.updatedAt });
  // chosen on another device: the wave here goes by them from now on
  if (before.artists !== null) recsChanged.dispatchEvent(new Event("change"));
  void addPictures(next.artists, next.updatedAt);
}

syncStatus.subscribe((state, before) => {
  if (useStore.getState().artists !== null && state.status?.changes !== before.status?.changes) void load();
});

/** The favourite artists, one list for all devices of the account. */
export function useFavorites(): FavoriteArtist[] | null {
  useEffect(() => void load(), []);
  return useStore((state) => state.artists);
}

export async function saveFavorites(picks: FavoritePick[]): Promise<boolean> {
  try {
    await seedFavorites(picks);
  } catch {
    return false;
  }
  await load();
  return true;
}
