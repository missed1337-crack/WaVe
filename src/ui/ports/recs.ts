import { catalog, player, usePlayerView, warmPool } from "@/engine";
import { createContinuation } from "@/engine/adapters";
import { useEffect, useState } from "react";
import { create } from "zustand";
import { coreRequest } from "@/data/core/request";
import { CORE_BASE_URL } from "@/engine/boot";
import type { Suggested } from "@/engine/continuation";
import {
  createRecsClient,
  skipsOnDislike,
  suggestRequest,
  type HomeMix,
  type NotInterestedResult,
  type NotInterestedScope,
  type RecsFailure,
} from "@/engine/recsClient";
import type { RankReason, Track, WaveMode } from "@/engine/types";
import { toEngineTrack } from "@/youtube/engine";
import { getYoutube } from "@/youtubeBoot";

export type { HomeMix, NotInterestedResult, NotInterestedScope, RecsFailure, Suppression } from "@/engine/recsClient";
export type { Suggested } from "@/engine/continuation";
export { waveMode, type RankReason, type Track, type WaveMode } from "@/engine/types";

export { chosenWave, FRESH_SHARES, waveTuning, type Tuning } from "@/engine/waveTuning";
export interface TasteArtist {
  name: string;
  weight: number;
  genres: string[];
}
export const waveTaste = () => coreRequest<TasteArtist[]>("GET", "/v1/recs/wave/taste");

const STYLES = [
  "cloud rap",
  "hip hop",
  "trap",
  "phonk",
  "electronic",
  "techno",
  "ambient",
  "rock",
  "pop",
  "house",
  "metal",
  "jazz",
  "indie",
  "drum and bass",
  "r&b",
  "lo-fi",
];
const MONTH_MS = 30 * 86400000;

export function stylesFromTags(tags: string[]): string[] {
  const text = tags
    .join(" ")
    .toLowerCase()
    .replace(/[-_]/g, " ")
    .replace(/hiphop/g, "hip hop");
  return STYLES.filter((style) => new RegExp("\\b" + style.replace("-", " ") + "\\b").test(text)).map((style) =>
    style.replace(" rap", "-rap").replace("hip hop", "hip-hop"),
  );
}

export async function artistGenres(name: string, signal: AbortSignal): Promise<string[]> {
  const key = "nuvo.artist.genres." + name.toLowerCase();
  try {
    const hit = JSON.parse(localStorage.getItem(key) ?? "null");
    if (hit?.until > Date.now() && Array.isArray(hit.genres)) return hit.genres;
  } catch {
    /* no cache */
  }
  const tags = await coreRequest<string[]>("GET", "/v1/sc/artist-genres?q=" + encodeURIComponent(name), undefined, signal);
  const genres = stylesFromTags(tags);
  try {
    localStorage.setItem(key, JSON.stringify({ genres, until: Date.now() + MONTH_MS }));
  } catch {
    /* storage full */
  }
  return genres;
}

export const recsEnabled: boolean = true;

export const recs = createRecsClient(CORE_BASE_URL, (input, init) => fetch(input, init));

const NONE = { track: null, reason: null };

export const useCurrentPick: () => { track: Track | null; reason: RankReason | null } = recsEnabled
  ? () => {
      const current = usePlayerView((view) => view.current);
      return current ? { track: current.track, reason: current.reason ?? null } : NONE;
    }
  : () => NONE;

export function dislike(track: Track, scope: NotInterestedScope): Promise<NotInterestedResult | RecsFailure> {
  if (recsEnabled && skipsOnDislike(player().getView(), track.id)) player().next();
  return recs.notInterested(track, scope);
}

/** False when the listener has given the wave nothing to go by yet. */
export function startWave(mode: WaveMode): Promise<boolean> {
  return player().startWave(mode);
}

export function playMix(mixId: string, tracks: Track[], startAt: number): void {
  player().playList(tracks, { startAt, context: `mix:${mixId}` });
}

export function useHomeMix(id: string | null): HomeMix | null | undefined {
  const [mix, setMix] = useState<{ id: string; mix: HomeMix | null } | null>(null);
  useEffect(() => {
    if (id === null) return;
    let live = true;
    void recs.homeMixes().then((all) => {
      if (live) setMix({ id, mix: all.find((found) => found.id === id) ?? null });
    });
    return () => {
      live = false;
    };
  }, [id]);
  return id === null ? null : mix?.id === id ? mix.mix : undefined;
}

export interface FavoritePick {
  kind: "song" | "artist";
  id: string;
  title: string;
  cover?: string;
}

const STARTER_LIMIT = 15;
const TOP_TRACKS_PER_ARTIST = 5;
const SEED_TIMEOUT_MS = 15_000;

export const recsChanged = new EventTarget();

export async function excludedPlaylists(): Promise<string[]> {
  const body = await coreRequest<{ items: Array<{ kind: string; id: string }> }>("GET", "/v1/recs/excluded");
  return body.items.filter((item) => item.kind === "playlist").map((item) => item.id);
}

export async function setPlaylistExcluded(id: string, excluded: boolean): Promise<void> {
  await coreRequest<void>(excluded ? "PUT" : "DELETE", `/v1/recs/excluded/playlist/${encodeURIComponent(id)}`);
  recsChanged.dispatchEvent(new Event("change"));
}

export function useExcludedPlaylists(): string[] | null {
  const [ids, setIds] = useState<string[] | null>(null);
  useEffect(() => {
    let live = true;
    const read = () =>
      void excludedPlaylists().then(
        (next) => live && setIds(next),
        () => undefined,
      );
    read();
    recsChanged.addEventListener("change", read);
    return () => {
      live = false;
      recsChanged.removeEventListener("change", read);
    };
  }, []);
  return ids;
}

export async function seedFavorites(picks: FavoritePick[]): Promise<Track[]> {
  const catalog = getYoutube().catalog;
  const signal = AbortSignal.timeout(SEED_TIMEOUT_MS);
  const lists = await Promise.all(
    picks.map(async (pick): Promise<Track[]> => {
      try {
        if (pick.kind === "song") return [toEngineTrack(await catalog.track(pick.id, signal))];
        const artist = await catalog.artist(pick.id, signal);
        return artist.tracks.slice(0, TOP_TRACKS_PER_ARTIST).map(toEngineTrack);
      } catch {
        return [];
      }
    }),
  );
  // Round-robin over the picks, so the cut at STARTER_LIMIT keeps something from every pick
  const interleaved: Track[] = [];
  const longest = Math.max(...lists.map((list) => list.length));
  for (let index = 0; index < longest; index += 1) {
    for (const list of lists) if (list[index]) interleaved.push(list[index]);
  }
  const seen = new Set<string>();
  const tracks = interleaved.filter((track) => !seen.has(track.id) && seen.add(track.id)).slice(0, STARTER_LIMIT);
  if (tracks.length === 0) throw new Error("no starters found");
  const saved = await recs.saveStarters(
    tracks,
    picks.flatMap(({ kind, id, title, cover }) => (kind === "artist" ? [{ id, title, cover: cover ?? "" }] : [])),
  );
  if (saved !== true) throw new Error(`starters not saved: ${saved}`);
  recsChanged.dispatchEvent(new Event("change"));
  void warmHome([...new Set(lists.flatMap((list) => list.slice(0, 1).map((track) => track.id)))]);
  return tracks;
}

export const useWarmup = create<{ phase: "idle" | "building" | "failed"; seeds: string[] }>(() => ({ phase: "idle", seeds: [] }));

export async function warmHome(seeds: readonly string[]): Promise<void> {
  useWarmup.setState({ phase: "building", seeds: [...seeds] });
  let stored = 0;
  try {
    await warmPool(seeds, () => {
      stored += 1;
      recsChanged.dispatchEvent(new Event("change"));
    });
    // Home asked for its mixes on the last change; that answer lands before the skeleton goes
    if (stored > 0) await recs.homeMixes();
  } finally {
    useWarmup.setState({ phase: stored > 0 ? "idle" : "failed" });
  }
}

export async function suggest(playlistId: string, trackIds: readonly string[]): Promise<Suggested[]> {
  if (trackIds.length === 0) return [];
  try {
    return await createContinuation(CORE_BASE_URL, catalog(), (input, init) => fetch(input, init)).next(suggestRequest(playlistId, trackIds));
  } catch {
    return [];
  }
}

export function playSuggestions(playlistId: string, picks: readonly Suggested[], startAt: number): void {
  const tracks = picks.map(({ reason: _reason, ...track }) => track);
  player().playList(tracks, { startAt, context: `suggest:${playlistId}` });
}
