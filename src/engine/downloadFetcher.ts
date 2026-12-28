import { fromSnapshot } from "./snapshot";
import type { Track } from "./types";

export const FETCH_TIMEOUT_MS = 120_000;
/** Songs fetched at the same time: a long playlist is waited for, a service is not flooded. */
export const LANES = 3;

export interface DownloadFetcherDeps {
  base: string;
  fetch: typeof fetch;
  ensureCached(track: Track, signal: AbortSignal): Promise<boolean>;
  log(message: string, error: unknown): void;
}

export class DownloadFetcher {
  private lanes = 0;
  private stopped = false;
  private again = false;
  private disposed = false;
  private readonly active = new Set<string>();
  private readonly fetched = new Set<string>();
  private readonly controller = new AbortController();

  constructor(private readonly deps: DownloadFetcherDeps) {}

  kick(): void {
    if (this.disposed) return;
    if (this.lanes > 0) {
      // the last lane may have just seen an empty list
      this.again = true;
      return;
    }
    this.again = false;
    this.stopped = false;
    this.fetched.clear();
    this.openLane();
  }

  dispose(): void {
    this.disposed = true;
    this.controller.abort();
  }

  private openLane(): void {
    this.lanes += 1;
    void this.loop().finally(() => {
      this.lanes -= 1;
      if (this.lanes === 0 && this.again) this.kick();
    });
  }

  /** Songs under way are still listed as waiting, so the list is longer than the lanes. */
  private async next(): Promise<Track | null> {
    const response = await this.deps.fetch(`${this.deps.base}/v1/downloads/waiting?limit=${LANES * 2}`, { signal: this.controller.signal });
    if (!response.ok) return null;
    const body = (await response.json()) as { items?: unknown[] };
    const free = (body.items ?? []).map((item) => fromSnapshot(item)).filter((track): track is Track => track !== null && !this.active.has(track.id));
    if (!free.length) return null;
    this.active.add(free[0].id);
    if (free.length > 1 && this.lanes < LANES && !this.disposed && !this.stopped) this.openLane();
    return free[0];
  }

  private async giveUp(id: string): Promise<boolean> {
    const response = await this.deps.fetch(`${this.deps.base}/v1/downloads/items/${encodeURIComponent(id)}/failed`, {
      method: "POST",
      signal: this.controller.signal,
    });
    return response.ok;
  }

  private async loop(): Promise<void> {
    try {
      while (!this.disposed && !this.stopped) {
        const item = await this.next();
        if (!item) return;
        try {
          let cached = false;
          if (!this.fetched.has(item.id)) {
            const signal = AbortSignal.any([this.controller.signal, AbortSignal.timeout(FETCH_TIMEOUT_MS)]);
            cached = await this.deps.ensureCached(item, signal).catch((error: unknown) => {
              this.deps.log("download fetch failed", error);
              return false;
            });
          }
          if (this.disposed) return;
          this.fetched.add(item.id);
          if (!cached) {
            if (!(await this.giveUp(item.id))) {
              this.stopped = true;
              return;
            }
            // asked for again later, it gets a fresh try
            this.fetched.delete(item.id);
          }
        } finally {
          this.active.delete(item.id);
        }
      }
    } catch (error) {
      if (!this.disposed) this.deps.log("download queue unavailable", error);
    }
  }
}
