/** The website's start: the same shell as in the app, then the visitor's core. Runs before the rest of the page. */
import { createAndroidShell } from "../android/shell";
import { gatewayFetch, routeElement } from "../android/web";
import { CORE_ORIGIN, onPhone, onWeb, outgrown } from "../coreOrigin";
import { createWebBridge, sendSongs } from "./bridge";
import { watchHomeScreen } from "./homeScreen";
import { standaloneNow, welcomeWanted } from "./welcome/wanted";

declare const __APP_VERSION__: string;

const RETURNED = "wave.web.returned";
const plain = typeof window === "undefined" ? null : window.fetch.bind(window);

async function enter(): Promise<void> {
  const response = await plain!(`${CORE_ORIGIN}/open`, { method: "POST" });
  if (!response.ok) throw new Error(String(response.status));
}

/** The server forgets visitors after months; the page then starts again as a new one. */
const watched: typeof fetch = async (input, init) => {
  const response = await plain!(input, init);
  if (response.status === 401 && response.headers.get("content-type")?.includes("json") && !sessionStorage.getItem(RETURNED)) {
    const body = (await response.clone().json().catch(() => null)) as { code?: string } | null;
    if (body?.code === "NO_VISITOR") {
      sessionStorage.setItem(RETURNED, "1");
      location.reload();
    }
  }
  return response;
};

function sayBusy(full: boolean): Promise<void> {
  const note = document.querySelector("#wave-start p");
  const again = document.querySelector<HTMLButtonElement>("#wave-start button");
  const russian = navigator.language.startsWith("ru");
  if (note) {
    if (full) note.textContent = russian ? "На сервере закончилось место" : "The server is out of disk space";
    else note.textContent = russian ? "Плеер сейчас не отвечает" : "The player does not answer right now";
  }
  return new Promise((resolve) => {
    if (!again) return;
    again.textContent = russian ? "Ещё раз" : "Try again";
    again.hidden = false;
    again.onclick = () => {
      again.hidden = true;
      if (note) note.textContent = "";
      resolve();
    };
  });
}

async function opened(): Promise<void> {
  for (;;) {
    try {
      await enter();
      sessionStorage.removeItem(RETURNED);
      return;
    } catch (error) {
      await sayBusy((error as Error).message === "507");
    }
  }
}

function startWeb(): Promise<void> {
  const bridge = createWebBridge();
  window.fetch = gatewayFetch(watched, CORE_ORIGIN);
  routeElement(HTMLMediaElement.prototype, CORE_ORIGIN);
  routeElement(HTMLImageElement.prototype, CORE_ORIGIN);
  const shell = createAndroidShell(bridge);
  // under the first page the player is as good as minimised
  const seen = () => !document.hidden && !document.documentElement.hasAttribute("data-welcome");
  let shown = seen();
  const view = () => ({ maximized: true, fullscreen: document.fullscreenElement !== null, visible: shown });
  window.nuvoShell = {
    ...shell,
    minimize: () => Promise.resolve(),
    close: () => Promise.resolve(),
    toggleFullscreen: async () => {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen?.();
    },
    getWinState: () => Promise.resolve(view()),
    onWinState: (listener) => {
      const tell = () => {
        shown = seen();
        listener(view());
      };
      document.addEventListener("visibilitychange", tell);
      window.addEventListener("wave:welcome", tell);
      document.addEventListener("fullscreenchange", tell);
      return () => {
        document.removeEventListener("visibilitychange", tell);
        window.removeEventListener("wave:welcome", tell);
        document.removeEventListener("fullscreenchange", tell);
      };
    },
    getAppInfo: () => Promise.resolve({ version: __APP_VERSION__, edition: "plain", platform: "web", packaged: true, compositor: "none", tiling: false }),
    addMusicFiles: (files) => (files ? sendSongs(files) : shell.addMusicFiles()),
  };
  document.documentElement.dataset.web = "";
  if (onPhone) document.documentElement.dataset.platform = "android";
  watchHomeScreen();
  let resized: ReturnType<typeof setTimeout> | undefined;
  window.addEventListener("resize", () => {
    clearTimeout(resized);
    resized = setTimeout(() => {
      if (!document.documentElement.hasAttribute("data-welcome") && outgrown() && navigator.mediaSession?.playbackState !== "playing") location.reload();
    }, 500);
  });
  // iPhone: play with the ring switch off, and go on when the screen locks
  const audio = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (audio) audio.type = "playback";
  if (!welcomeWanted({ search: location.search, hash: location.hash, standalone: standaloneNow() })) return opened();
  return import("./welcome").then(({ showWelcome }) => showWelcome({ enter, open: opened }), opened);
}

export const webReady: Promise<void> = onWeb ? startWeb() : Promise.resolve();
