import { WorkerHost, type WorkerWindow } from "../../electron/youtube/host";
import type { Bridge } from "./bridge";

/** The same worker as on the desktop, in a second WebView; every open one has its own number. */
export function androidYoutube(bridge: Bridge, audible: () => boolean): WorkerHost {
  let opened = 0;
  const host = new WorkerHost(
    (): WorkerWindow => {
      const contentsId = ++opened;
      bridge.send("worker.open", { contentsId });
      return {
        contentsId,
        send: (_channel, job) => bridge.send("worker.job", { contentsId, job }),
        destroy: () => bridge.send("worker.close", { contentsId }),
        onClosed: (listener) => bridge.on<{ contentsId: number }>("worker.gone", (gone) => gone.contentsId === contentsId && listener()),
        onLoadFailed: (listener) =>
          bridge.on<{ contentsId: number; reason: string }>("worker.failed", (failed) => failed.contentsId === contentsId && listener(failed.reason)),
      };
    },
    (message) => console.warn(message),
    undefined,
    audible,
  );
  bridge.on<{ contentsId: number }>("worker.hello", ({ contentsId }) => host.hello(contentsId));
  bridge.on<{ contentsId: number; message: unknown }>("worker.done", ({ contentsId, message }) => host.done(contentsId, message));
  return host;
}
