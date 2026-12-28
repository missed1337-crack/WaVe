import type { FetchLike, Innertube } from "../http";
import { YtError } from "../types";
import { downloadWhole } from "./download";
import { PlayerScript } from "./player";
import { StreamResolver, type ResolveOptions, type YtSource } from "./resolver";
import { SignedInTv, type SignedInDeps } from "./tv";
import type { WorkerBridge } from "./worker";

export type { ResolveOptions, YtSource } from "./resolver";

/** YouTube refuses it to guests on many networks, so it tells whether the account works. */
const CHECK_SONG = "kJQP7kiw5Fk";

export interface YtPlayback {
  resolve(track: { id: string }, options: ResolveOptions, signal: AbortSignal): Promise<YtSource>;
  fetchWhole(source: Pick<YtSource, "url" | "progressive" | "bytes" | "mimeType" | "sizeBytes">, signal: AbortSignal): Promise<Blob>;
  /** Plays the start of a song through the account and nothing else; the answer is how long it took. */
  checkAccount(signal: AbortSignal): Promise<number>;
  warmUp(): void;
  reset(): void;
}

export interface PlaybackRuntimeDeps {
  yt: Innertube;
  fetch: FetchLike;
  worker: WorkerBridge;
  account: SignedInDeps["account"];
  playThroughAccount(): boolean;
  log?: (message: string) => void;
}

export function createPlayback(deps: PlaybackRuntimeDeps): YtPlayback {
  const player = new PlayerScript(deps.fetch, deps.worker);
  const signedIn = new SignedInTv({
    yt: deps.yt,
    fetch: deps.fetch,
    worker: deps.worker,
    account: deps.account,
    playThroughAccount: deps.playThroughAccount,
  });
  const resolver = new StreamResolver({
    yt: deps.yt,
    fetch: deps.fetch,
    worker: deps.worker,
    player,
    signedIn,
    log: deps.log,
  });
  return {
    resolve: (track, options, signal) => resolver.resolve(track, options, signal),
    async fetchWhole(source, signal) {
      if (source.bytes) return source.bytes;
      if (source.progressive) return source.progressive.whole;
      if (!source.url) throw new YtError("rejected-stream", { text: "nothing to download" });
      const blob = await downloadWhole(deps.fetch, source.url, source.sizeBytes, source.mimeType, signal);
      if (!blob) throw new YtError("rejected-stream", { text: "not cacheable" });
      return blob;
    },
    async checkAccount(signal) {
      if (!signedIn.enabled()) throw new YtError(signedIn.switchedOff() ? "account-off" : "sign-in-required");
      const from = performance.now();
      const source = await signedIn.resolve(CHECK_SONG, { progressive: true }, signal, true);
      source.progressive?.whole.catch(() => undefined);
      source.progressive?.release();
      resolver.reset();
      return Math.round(performance.now() - from);
    },
    warmUp() {
      // The worker starts on the first stream that needs it, so an idle app keeps no second renderer
      void deps.yt.visitor.get();
      void player.playerId(new AbortController().signal).catch(() => undefined);
      // every song of a signed-in user needs the account's identity: a cold worker would eat the first song's time for it
      if (signedIn.enabled()) void deps.worker.tvIdentity().catch(() => undefined);
    },
    reset() {
      resolver.reset();
      deps.yt.visitor.reset();
    },
  };
}
