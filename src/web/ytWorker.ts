/** The desktop's YouTube worker in a frame without an origin: its requests go through the page around it. */
import { GOOG_API_KEY } from "bgutils-js/utils";
import { bgutilsBotGuard } from "../../electron/youtube/worker/botguard";
import { createPlayerSolver } from "../../electron/youtube/worker/solver";
import { ContentTokens, TvIdentities, type TokenEnv } from "../../electron/youtube/worker/tokens";
import { PlayerTransforms } from "../../electron/youtube/worker/transform";
import { createBridge } from "../android/bridge";

interface Job {
  id: number;
  op: "content-token" | "tv-identity" | "player-transform";
  args: { identifier?: string; playerId?: string; n?: string[]; sig?: string[] };
}

const port: Parameters<typeof createBridge>[0] = { postMessage: (message) => parent.postMessage(message, "*"), onmessage: null };
window.addEventListener("message", (event: MessageEvent<string>) => {
  if (event.source === parent && typeof event.data === "string") port.onmessage?.(event);
});
const bridge = createBridge(port);

const env: TokenEnv = {
  fetch: async (input, init) => {
    const url = String(input);
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    const answer = await bridge.call<{ status: number; type: string; text: string }>("fetch", { url, method: init?.method, headers, body: init?.body });
    return new Response(answer.text, { status: answer.status, headers: { "content-type": answer.type } });
  },
  loadInterpreter: (url) => bridge.call<string>("script", { url }),
  botguard: bgutilsBotGuard(),
  apiKey: GOOG_API_KEY,
};
const transforms = new PlayerTransforms(env.fetch, createPlayerSolver);
const content = new ContentTokens(env);
const tv = new TvIdentities(env, async (playerId) => {
  const timestamp = await transforms.timestamp(playerId);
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
