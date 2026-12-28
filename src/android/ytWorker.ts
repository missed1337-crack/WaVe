/** The desktop's YouTube worker (electron/youtube/worker/preload.ts) in a WebView on www.youtube.com. */
import { GOOG_API_KEY } from "bgutils-js/utils";
import { bgutilsBotGuard } from "../../electron/youtube/worker/botguard";
import { createPlayerSolver } from "../../electron/youtube/worker/solver";
import { ContentTokens, TvIdentities, type TokenEnv } from "../../electron/youtube/worker/tokens";
import { PlayerTransforms } from "../../electron/youtube/worker/transform";
import { interpreterUrlAllowed } from "../../electron/youtube/validate";
import { createBridge } from "./bridge";

interface Job {
  id: number;
  op: "content-token" | "tv-identity" | "player-transform";
  args: { identifier?: string; playerId?: string; n?: string[]; sig?: string[] };
}

if (location.origin === "https://www.youtube.com") {
  const bridge = createBridge((window as unknown as { nuvoWorker: Parameters<typeof createBridge>[0] }).nuvoWorker);
  const env: TokenEnv = {
    fetch: (input, init) => fetch(input, { ...init, credentials: "include" }),
    loadInterpreter: (url) => (interpreterUrlAllowed(url) ? bridge.call<string>("script", { url }) : Promise.reject(new Error("interpreter host refused"))),
    botguard: bgutilsBotGuard(),
    apiKey: GOOG_API_KEY,
  };
  const transforms = new PlayerTransforms(env.fetch, createPlayerSolver);
  const content = new ContentTokens(env);
  const tv = new TvIdentities(env, async (playerId) => {
    const timestamp = await transforms.timestamp(playerId);
    // The identity is asked for before the first track: the player is ready by then.
    void transforms.warm(playerId).catch(() => undefined);
    return timestamp;
  });
  const run = ({ op, args }: Job): Promise<unknown> => {
    if (op === "content-token") return content.mint(args.identifier!);
    if (op === "tv-identity") return tv.get();
    return transforms.transform(args.playerId!, args.n ?? [], args.sig ?? []);
  };
  bridge.on<Job>("job", (job) => {
    run(job).then(
      (value) => bridge.send("done", { id: job.id, value }),
      (error: unknown) => bridge.send("done", { id: job.id, error: String((error as Error)?.message ?? error) }),
    );
  });
  bridge.send("hello");
}
