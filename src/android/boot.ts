/** Runs before the rest of the page: everything after it finds the same shell the desktop has. */
import { onAndroid } from "../coreOrigin";
import { createBridge } from "./bridge";
import { createAndroidShell } from "./shell";
import { gatewayFetch, routeElement } from "./web";

/** The page's storage belongs to its port; the app keeps a copy in case that port is taken one day. */
function keepStorageCopy(save: (copy: Record<string, string>) => void): void {
  let last = "";
  const copy = () => {
    const all = { ...localStorage } as Record<string, string>;
    const text = JSON.stringify(all);
    if (text === last) return;
    last = text;
    save(all);
  };
  setInterval(copy, 30_000);
  window.addEventListener("pagehide", copy);
  document.addEventListener("visibilitychange", copy);
}

if (onAndroid) {
  const bridge = createBridge((window as unknown as { nuvoNative: Parameters<typeof createBridge>[0] }).nuvoNative);
  const { origin } = location;
  window.fetch = gatewayFetch(window.fetch.bind(window), origin);
  routeElement(HTMLMediaElement.prototype, origin);
  routeElement(HTMLImageElement.prototype, origin);
  window.open = (url) => {
    bridge.send("app.openUrl", { url: String(url) });
    return null;
  };
  window.nuvoShell = createAndroidShell(bridge);
  document.documentElement.dataset.platform = "android";
  if (location.hash.split("?")[0] === "#/search" && !location.hash.includes("link=1")) {
    history.replaceState(history.state, "", "#/");
  }
  bridge.on("launcher.home", () => window.dispatchEvent(new Event("nuvo-launcher-home")));
  bridge.on("storage.copy", () => bridge.send("storage.save", { ...localStorage }));
  keepStorageCopy((copy) => bridge.send("storage.save", copy));
}
