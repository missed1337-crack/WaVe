import { sanitizeCss } from "@/data/look/appearance/cssSanitizer";
import type { DeeplinkTarget, MainSettingsView, NuvoShell, WallpaperImport, WinState } from "@/shell/nuvoShell";
import type { RemoteCommand } from "@/engine/types";
import { parseDeeplink } from "../../electron/app/deeplink";
import { CORE_ORIGIN } from "../coreOrigin";
import type { Bridge } from "./bridge";
import { pickFile, readCover, readTheme } from "./files";
import { androidYoutube } from "./youtube";

declare const __APP_VERSION__: string;

const SETTINGS_KEY = "nuvo.android.settings";
const nothing = () => Promise.resolve();
const never = () => () => undefined;

type Kept = Pick<MainSettingsView, "appearance" | "profiles" | "trackChangeNotice">;
type Proxy = MainSettingsView["proxy"] & { inForce: string | null };

const DEFAULTS: Kept = {
  trackChangeNotice: false,
  appearance: { safe: false, failedStarts: 0 },
  profiles: { active: "main", askAtStart: true, list: [{ id: "main", name: "", tiles: [] }] },
};

function readKept(): Kept {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}") as Partial<Kept>) };
  } catch {
    return DEFAULTS;
  }
}

async function post<T>(path: string, body?: BodyInit, headers?: Record<string, string>): Promise<T> {
  const response = await fetch(`${CORE_ORIGIN}${path}`, { method: "POST", body, headers });
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return (await response.json()) as T;
}

const importPicture = (kind: "wallpaper" | "scene-media", file: File): Promise<WallpaperImport> =>
  post<WallpaperImport>(`/shell/${kind}`, file).catch(() => ({ ok: false, error: "write" }));

export function createAndroidShell(bridge: Bridge): NuvoShell {
  let playing = false;
  const youtube = androidYoutube(bridge, () => playing);
  const clipNames = new Map<string, string>();
  let win: WinState = { maximized: true, fullscreen: true, visible: true };
  bridge.on<{ visible: boolean }>("visible", ({ visible }) => {
    win = { ...win, visible };
  });
  const target = (raw: string | null): DeeplinkTarget | null => (raw ? parseDeeplink(raw) : null);

  const view = async (): Promise<MainSettingsView> => {
    const { inForce, ...proxy } = await bridge.call<Proxy>("proxy.get");
    return {
      ...readKept(),
      proxy,
      proxyInForce: inForce,
      keepInTray: false,
      trayHintShown: true,
      autoUpdate: false,
      updateCheck: false,
      menuEntry: false,
      menuEntryAvailable: false,
      pocketOnTop: false,
      discord: { enabled: false },
    };
  };

  return {
    minimize: () => bridge.call("app.toBackground"),
    toggleMaximize: nothing,
    toggleFullscreen: nothing,
    close: () => bridge.call("app.toBackground"),
    getWinState: () => Promise.resolve(win),
    onWinState: (listener) => bridge.on<{ visible: boolean }>("visible", ({ visible }) => listener({ ...win, visible })),
    getAppInfo: () => Promise.resolve({ version: __APP_VERSION__, edition: "plain", platform: "android", packaged: true, compositor: "none", tiling: false }),
    notify: (title, body) => bridge.call("app.notify", { title, body }),
    quit: () => bridge.call("app.quit"),
    onBeforeQuit: (listener) => bridge.on("beforeQuit", listener),
    quitReady: () => bridge.send("app.quitReady"),
    applyIcon: nothing,
    reveal: (path) => bridge.call("file.show", { path }),
    saveTextFile: (name, text) => bridge.call("file.save", { name, text }),
    chromiumUsage: () => bridge.call("cache.usage"),
    clearChromiumCache: () => bridge.call("cache.clear"),
    systemMuted: () => Promise.resolve(null),
    unmuteSystem: nothing,
    takePendingLink: async () => target(await bridge.call<string | null>("link.take")),
    onLink: (listener) =>
      bridge.on<string>("link", (raw) => {
        const found = target(raw);
        if (found) listener(found);
      }),
    getCoreStatus: () => bridge.call("core.status"),
    onCoreStatus: (listener) => bridge.on("core.status", listener),
    sendPlayerState: (state) => {
      playing = state.status === "playing";
      bridge.send("player.state", state);
    },
    onRemoteCommand: (listener) => bridge.on<RemoteCommand>("command", listener),
    onNetworkChanged: (listener) => bridge.on("network", () => listener()),
    onAppCommand: never,
    getTrayStatus: () => Promise.resolve({ available: false, keepInTray: false }),
    getMainSettings: view,
    setMainSetting: async (key, value) => {
      if (key === "proxy") return bridge.call("proxy.set", value);
      if (!(key in DEFAULTS)) return { ok: false, error: "not on Android" };
      try {
        const kept = readKept();
        const next = key === "appearance" ? { ...kept.appearance, ...(value as object) } : value;
        localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...kept, [key]: next }));
        return { ok: true };
      } catch {
        return { ok: false, error: "storage" };
      }
    },
    getDiscordStatus: () => Promise.resolve({ state: "off" }),
    getUpdateState: () => Promise.resolve({ phase: "off", mode: "off" }),
    onUpdateState: never,
    checkForUpdate: nothing,
    installUpdate: () => Promise.resolve(false),
    openReleasePage: () => Promise.resolve(false),
    setGlobalShortcuts: () => Promise.resolve([]),
    notchUpdateLyrics: () => undefined,
    notchUpdatePlaylists: () => undefined,
    notchUpdateSettings: () => undefined,
    togglePocket: nothing,
    getPocketStatus: () => Promise.resolve(null),
    onPocketOpen: never,
    pocketUpdateFeed: () => undefined,
    getPanelStatus: () => Promise.resolve({ session: "android", supported: false, placementError: null, displays: [], panel: null }),
    installPanelWidget: () => Promise.resolve({ ok: false, error: "unsupported" }),
    enablePanelWidget: () => Promise.resolve({ ok: false, error: "unsupported" }),
    openExtensionsApp: () => Promise.resolve(false),
    youtubeCall: (op, args) => youtube.request(op, args),
    listSystemFonts: () => bridge.call("fonts.list"),
    importFontFile: async () => {
      const file = await pickFile(".ttf,.otf,.woff2,font/*");
      if (!file) return { ok: false, error: "cancelled" };
      return post<Awaited<ReturnType<NuvoShell["importFontFile"]>>>("/shell/fonts", file, { "x-nuvo-name": encodeURIComponent(file.name) }).catch(
        () => ({ ok: false, error: "write" }) as const,
      );
    },
    deleteFontFile: (id) =>
      fetch(`${CORE_ORIGIN}/shell/fonts/${id}`, { method: "DELETE" })
        .then((response) => response.json() as Promise<boolean>)
        .catch(() => false),
    importWallpaper: (file) => importPicture("wallpaper", file),
    clearWallpaper: () => fetch(`${CORE_ORIGIN}/shell/wallpaper`, { method: "DELETE" }).then(() => undefined),
    importSceneMedia: (file) => importPicture("scene-media", file),
    pickCoverImage: async () => {
      const file = await pickFile("image/png,image/jpeg,image/webp");
      return file ? readCover(file) : { ok: false, error: "cancelled" };
    },
    exportTheme: (name, text) => {
      // eslint-disable-next-line no-control-regex
      const base = name
        .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]/g, "-")
        .replace(/^\.+/, "")
        .trim()
        .slice(0, 40);
      return bridge.call<boolean>("file.save", { name: `${base || "theme"}.nuvotheme.json`, text }).catch(() => "failed" as const);
    },
    importThemeFile: async () => {
      const file = await pickFile(".json,application/json");
      if (!file) return { ok: false, error: "cancelled" };
      const read = await readTheme(file);
      if (!read.ok) return read;
      try {
        const css = (JSON.parse(read.text) as { css?: unknown } | null)?.css;
        if (typeof css === "string" && css.length > 0 && !sanitizeCss(css).ok) return { ok: false, error: "theme_css" };
      } catch {
        // the theme parser names the mistake
      }
      return read;
    },
    addMusicFolder: () => bridge.call("local.addFolder"),
    addMusicFiles: () => bridge.call("local.addFiles"),
    revealLocalTrack: (trackId) => bridge.call("local.show", { trackId }),
    recognizeFile: (file) => post<{ id: string }>("/shell/recognize", file).catch(() => null),
    saveAsFiles: (request) => bridge.call("export.files", request),
    saveDocument: (request) => bridge.call("export.document", request),
    clipBegin: async (name) => {
      const { id } = await post<{ id: string }>("/shell/clip");
      clipNames.set(id, name);
      return { id };
    },
    clipWrite: (id, bytes) => post<boolean>(`/shell/clip/${id}/video`, new Blob([bytes as Uint8Array<ArrayBuffer>])),
    clipAudio: (id, bytes) => post<boolean>(`/shell/clip/${id}/audio`, new Blob([bytes as Uint8Array<ArrayBuffer>])),
    clipFinish: async ({ id, ...request }) => {
      const result = await post<{ path: string } | { error: string }>(`/shell/clip/${id}/finish`, JSON.stringify({ ...request, name: clipNames.get(id) }));
      clipNames.delete(id);
      if ("path" in result) bridge.send("file.saved", { path: result.path });
      return result;
    },
    clipCancel: (id) => {
      clipNames.delete(id);
      return fetch(`${CORE_ORIGIN}/shell/clip/${id}`, { method: "DELETE" }).then(() => undefined);
    },
    appearanceReady: () => bridge.send("app.ready"),
    haptic: (kind) => bridge.send("app.haptic", { kind }),
    appearanceApplying: () => undefined,
    setThumbarLabels: (labels) => bridge.send("player.labels", labels),
    accountOpen: (service) => bridge.call("account.open", { service }),
    accountCall: (service, { path, params }) => bridge.call("account.call", { service, path, params }),
    accountClose: (service) => bridge.call("account.close", { service }),
    accountForget: (service) => bridge.call("account.forget", { service }),
  };
}
