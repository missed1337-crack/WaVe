import { useSyncExternalStore } from "react";
import type { CatalogPort } from "./adapters";
import type { Alternative } from "./sources/ports";
import { bootEngine, type BootDeps, type Booted } from "./boot";
import type { Engine } from "./engine";
import { isLocalId, type PlayerView, type RepeatMode, type Track } from "./types";

let booted: Booted | null = null;

export function startEngine(deps: BootDeps): Booted {
  booted ??= bootEngine(deps);
  return booted;
}

export function stopEngine(): void {
  booted?.dispose();
  booted = null;
}

export function player(): Engine {
  if (!booted) throw new Error("engine not started");
  return booted.engine;
}

export function catalog(): CatalogPort {
  if (!booted) throw new Error("engine not started");
  return booted.catalog;
}

export function warmPool(seeds: readonly string[], onStored: () => void): Promise<void> {
  if (!booted) throw new Error("engine not started");
  return booted.pool.warm(seeds, onStored);
}

export function soundBus() {
  if (!booted) throw new Error("engine not started");
  return booted.decks.soundBus;
}

export function clock() {
  if (!booted) throw new Error("engine not started");
  return booted.decks.clock;
}

export function outputs() {
  if (!booted) throw new Error("engine not started");
  return booted.output;
}

/** Module scope so React keeps one subscription across renders. */
const subscribeToPlayer = (listener: () => void) => player().subscribe(listener);

export function usePlayerView<T>(selector: (view: PlayerView) => T): T {
  const engine = player();
  return useSyncExternalStore(subscribeToPlayer, () => selector(engine.getView()));
}

const subscribeIfStarted = (listener: () => void) => booted?.engine.subscribe(listener) ?? (() => undefined);
const isPlaying = () => booted?.engine.getView().status === "playing";

/** False before the engine stands: the sign-in and the error page are drawn without it. */
export const usePlaying = (): boolean => useSyncExternalStore(subscribeIfStarted, isPlaying);

const songId = () => booted?.engine.getView().current?.track.id ?? null;

/** The song on the player, whether it sounds or waits; none before the engine stands. */
export const usePlayingId = (): string | null => useSyncExternalStore(subscribeIfStarted, songId);

export function nextRepeat(mode: RepeatMode, station: boolean): RepeatMode {
  const order: RepeatMode[] = station ? ["off", "one"] : ["off", "all", "one"];
  return order[(order.indexOf(mode) + 1) % order.length];
}

export { stateLine, streamHover, fallbackReason, STATE_LINE_EN, STATE_LINE_RU } from "./stateLine";
export { gainFromSlider, sliderFromGain } from "./tempo";
export { isStation, waveMode } from "./types";
export type { PlayerView, QueueEntry, RepeatMode, Track, SurfaceState, RemoteCommand, WaveMode } from "./types";
export type { TransitionPolicy, TransitionInput, TransitionPlan, SpanResolver } from "./audio/decks";
export type { SpectrumFrame, SpectrumListener } from "./audio/spectrum";

export function kickDownloads(): void {
  booted?.downloads.kick();
}

const KEEP_MS = 4 * 60_000;

/** Keeps the whole song on this device; one that only streams is otherwise kept after a while or not at all. */
export async function keepSong(track: Track): Promise<boolean> {
  if (!booted || isLocalId(track.id)) return true;
  return booted.precache.ensureCached(track, AbortSignal.timeout(KEEP_MS)).catch(() => false);
}

export async function chooseSource(trackId: string, alternative: Omit<Alternative, "reason"> | null): Promise<void> {
  if (!booted) return;
  if (alternative) await booted.resolver.choose(trackId, alternative);
  else await booted.resolver.reject(trackId);
  await booted.resolver.dropCached(trackId);
}

export function kickOfflineFill(): void {
  if (booted) booted.precache.statusChanged(booted.engine.getView().status);
}
