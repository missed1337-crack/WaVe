import { waveTuning } from "./waveTuning";
import type { ContinuationRequest, Suggested } from "./continuation";
import { fromSnapshot } from "./snapshot";
import { waveMode, type RankReason } from "./types";

/** Short batches: a skip changes what plays a few songs later, not ten. */
export const WAVE_BATCH = 5;
/** Below this many unheard songs the wave looks up more before they run out. */
export const FEW_UNHEARD = 20;
export const FILL_WAIT_MS = 15_000;

interface Batch {
  items: Suggested[];
  unheard: number;
  seeds: string[];
}

export type Warm = (seeds: readonly string[], onStored: () => void) => Promise<void>;

export function createWave(base: string, doFetch: typeof fetch, warm: Warm): (request: ContinuationRequest) => Promise<Suggested[]> {
  let filling: Promise<void> | null = null;

  const ask = async (request: ContinuationRequest): Promise<Batch> => {
    const { artists, fresh } = waveTuning();
    const response = await doFetch(`${base}/v1/recs/wave`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: waveMode(request.context),
        artists: artists.length ? artists : undefined,
        fresh,
        recent: request.recent,
        sessionId: request.sessionId ?? undefined,
        limit: request.limit,
        tzOffsetMin: new Date().getTimezoneOffset(),
      }),
    });
    if (!response.ok) throw new Error(`wave answered ${response.status}`);
    const body = (await response.json()) as { items?: Array<{ track: unknown; reason?: RankReason }>; unheard?: number; seeds?: string[] };
    const items = (body.items ?? []).flatMap((item): Suggested[] => {
      const track = fromSnapshot(item.track);
      return track ? [item.reason ? { ...track, reason: item.reason } : track] : [];
    });
    return { items, unheard: body.unheard ?? 0, seeds: body.seeds ?? [] };
  };

  // Resolves with the first list stored; the others go on in the background
  const fill = (seeds: readonly string[]): Promise<void> => {
    filling ??= new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, FILL_WAIT_MS);
      void warm(seeds, resolve)
        .catch(() => undefined)
        .finally(() => {
          clearTimeout(timer);
          filling = null;
          resolve();
        });
    });
    return filling;
  };

  return async (request) => {
    const first = await ask(request);
    if (first.unheard >= FEW_UNHEARD || first.seeds.length === 0) return first.items;
    const stored = fill(first.seeds);
    const enough = waveMode(request.context) === "mine" ? first.items.length > 0 : first.items.length >= request.limit;
    if (enough) return first.items;
    await stored;
    const second = await ask(request);
    return second.items.length > first.items.length ? second.items : first.items;
  };
}
