/** Answers what the Android app answers natively, with the means of a browser tab and the site's server. */
import type { Bridge } from "../android/bridge";
import { interpreterUrlAllowed } from "../../electron/youtube/validate";
import { CORE_ORIGIN } from "../coreOrigin";

const SONG = /\.(mp3|flac|m4a|aac|ogg|oga|opus|wav)$/i;
const LOOK_MS = 1500;
const FRAME = "/worker.html";

type Args = Record<string, unknown>;

export function download(href: string, name: string): void {
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
}

function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  download(url, name);
  // Safari reads the address after the click
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function pickSongs(folder: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.hidden = true;
    if (folder) input.webkitdirectory = true;
    // iPhone greys songs out when only extensions are named
    else input.accept = "audio/*,.mp3,.flac,.m4a,.aac,.ogg,.oga,.opus,.wav";
    const finish = (files: File[]) => {
      input.remove();
      resolve(files);
    };
    input.addEventListener("change", () => finish([...(input.files ?? [])]), { once: true });
    input.addEventListener("cancel", () => finish([]), { once: true });
    document.body.append(input);
    input.click();
  });
}

async function messageOf(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { message?: string } | null;
  return body?.message || `${response.status}`;
}

/** The songs go to the visitor's own folder on the server; the core plays them from there. */
export async function sendSongs(files: File[]): Promise<{ added: number } | { error: string } | null> {
  const songs = files.filter((file) => SONG.test(file.name));
  if (songs.length === 0) return files.length ? { error: files[0].name } : null;
  let added = 0;
  let error = "";
  for (const song of songs) {
    try {
      const response = await fetch(`${CORE_ORIGIN}/shell/music`, { method: "POST", body: song, headers: { "x-nuvo-name": encodeURIComponent(song.name) } });
      if (response.ok) added += 1;
      else error ||= await messageOf(response);
    } catch (failure) {
      error ||= String((failure as Error).message);
    }
  }
  return added ? { added } : { error };
}

async function exportFiles(args: Args): Promise<{ jobId: string } | { error: string }> {
  const response = await fetch(`${CORE_ORIGIN}/shell/export`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(args) });
  if (!response.ok) return { error: await messageOf(response) };
  const started = (await response.json()) as { jobId: string; dir: string; total?: number } | { error: string };
  if ("jobId" in started) {
    // one growing archive: a browser asks about every file of many, and the server need not keep them all
    if ((started.total ?? 1) > 1) download(`${CORE_ORIGIN}/shell/archive/${started.dir}?job=${started.jobId}`, `${cleanName(String(args.label ?? ""))}.zip`);
    else void fetchSaved(started.jobId, started.dir);
  }
  return started;
}

/** The core gathers the songs on the server; the browser takes them when all are there. */
async function fetchSaved(jobId: string, dir: string): Promise<void> {
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, LOOK_MS));
    const jobs = await fetch(`${CORE_ORIGIN}/v1/downloads`).then(
      (response) => (response.ok ? (response.json() as Promise<{ items: { id: string; status: string }[] }>) : null),
      () => null,
    );
    if (!jobs) continue;
    const job = jobs.items.find((item) => item.id === jobId);
    if (job?.status === "running") continue;
    if (job?.status !== "done") return;
    const names = (await fetch(`${CORE_ORIGIN}/shell/saved/${dir}`).then((response) => (response.ok ? response.json() : []))) as string[];
    for (const name of names) {
      download(`${CORE_ORIGIN}/shell/saved/${dir}/${encodeURIComponent(name)}`, name);
      await new Promise((resolve) => setTimeout(resolve, 600));
    }
    return;
  }
}

const cleanName = (title: string) =>
  // eslint-disable-next-line no-control-regex
  title.replace(/[\u0000-\u001f\u007f/\\:*?"<>|]/g, "_").trim().slice(0, 120) || "WaVe";

async function exportDocument(args: Args): Promise<{ path: string } | { error: string }> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(args)) if (key !== "title" && typeof value === "string") query.set(key, value);
  const response = await fetch(`${CORE_ORIGIN}/shell/document?${query.toString().replace(/\+/g, "%20")}`);
  if (!response.ok) return { error: await messageOf(response) };
  const title = args.kind === "playlist" ? cleanName(String(args.title ?? "")) : args.kind === "library" ? "WaVe library" : "WaVe listening";
  const name = `${title}.${String(args.format)}`;
  downloadBlob(await response.blob(), name);
  return { path: name };
}

export function createWebBridge(): Bridge {
  const listeners = new Map<string, Set<(payload: never) => void>>();
  const emit = (event: string, payload: unknown) => {
    for (const listener of listeners.get(event) ?? []) listener(payload as never);
  };
  let frame: { id: number; element: HTMLIFrameElement; off(): void } | null = null;

  const closeFrame = (id = frame?.id) => {
    if (!frame || frame.id !== id) return;
    frame.off();
    frame.element.remove();
    frame = null;
  };

  /** YouTube's scripts run in a frame without an origin; the page makes its few requests for it. */
  const serve = async (op: string, args: Args): Promise<unknown> => {
    const url = String(args.url);
    if (op === "script") {
      if (!interpreterUrlAllowed(url)) throw new Error("interpreter host refused");
      const response = await fetch(`${CORE_ORIGIN}/shell/script?url=${encodeURIComponent(url)}`);
      if (!response.ok) throw new Error(`interpreter answered ${response.status}`);
      return response.text();
    }
    if (op !== "fetch" || !url.startsWith("https://www.youtube.com/")) throw new Error("address refused");
    const response = await fetch(url, { method: String(args.method ?? "GET"), headers: args.headers as Record<string, string>, body: (args.body as string | undefined) ?? undefined });
    return { status: response.status, type: response.headers.get("content-type") ?? "text/plain", text: await response.text() };
  };

  const openFrame = (id: number) => {
    closeFrame();
    const element = document.createElement("iframe");
    element.setAttribute("sandbox", "allow-scripts");
    element.hidden = true;
    element.title = "";
    const receive = (event: MessageEvent<unknown>) => {
      if (event.source !== element.contentWindow || typeof event.data !== "string") return;
      const message = JSON.parse(event.data) as { id: number; op: string; args?: Args };
      if (message.op === "hello") return emit("worker.hello", { contentsId: id });
      if (message.op === "done") return emit("worker.done", { contentsId: id, message: message.args });
      const reply = (answer: object) => element.contentWindow?.postMessage(JSON.stringify({ id: message.id, ...answer }), "*");
      serve(message.op, message.args ?? {}).then(
        (value) => reply({ value }),
        (error: unknown) => reply({ error: String((error as Error)?.message ?? error) }),
      );
    };
    window.addEventListener("message", receive);
    frame = { id, element, off: () => window.removeEventListener("message", receive) };
    element.addEventListener("error", () => emit("worker.failed", { contentsId: id, reason: "frame" }));
    element.src = FRAME;
    document.body.append(element);
  };

  const run = async (op: string, args: Args): Promise<unknown> => {
    switch (op) {
      case "proxy.get":
        return { mode: "system", hasPassword: false, passwordStorable: false, inForce: null };
      case "core.status":
        return "ready";
      case "link.take":
        return null;
      case "app.openUrl":
        return void window.open(String(args.url), "_blank", "noopener,noreferrer");
      case "file.save":
        downloadBlob(new Blob([String(args.text)], { type: "application/octet-stream" }), String(args.name));
        return true;
      case "file.saved":
      case "file.show": {
        const name = String(args.path).split(/[\\/]/).pop() ?? "";
        if (name.endsWith(".mp4")) download(`${CORE_ORIGIN}/shell/saved/clips/${encodeURIComponent(name)}`, name);
        return name.endsWith(".mp4");
      }
      case "local.addFiles":
        return sendSongs(await pickSongs(false));
      case "local.addFolder": {
        const sent = await sendSongs(await pickSongs(true));
        return sent && "added" in sent ? { root: { id: 0, path: "" } } : sent;
      }
      case "export.files":
        return exportFiles(args);
      case "export.document":
        return exportDocument(args);
      case "fonts.list":
        return { ok: false };
      case "cache.usage": {
        const usage = await navigator.storage?.estimate().catch(() => null);
        return { httpCacheBytes: usage?.usage ?? 0, codeCacheBytes: 0, localStorageBytes: 0, indexedDbBytes: 0, serviceWorkerBytes: 0, blobBytes: 0, path: "" };
      }
      case "worker.open":
        return openFrame(args.contentsId as number);
      case "worker.job":
        if (frame?.id === args.contentsId) frame?.element.contentWindow?.postMessage(JSON.stringify({ event: "job", payload: args.job }), "*");
        return null;
      case "worker.close":
        return closeFrame(args.contentsId as number);
      case "account.open":
        return "closed";
      default:
        return false;
    }
  };

  return {
    call: <T>(op: string, args?: unknown) => run(op, (args ?? {}) as Args) as Promise<T>,
    send: (op, args) => void run(op, (args ?? {}) as Args),
    on: (event, listener) => {
      const set = listeners.get(event) ?? new Set();
      listeners.set(event, set.add(listener));
      return () => set.delete(listener);
    },
  };
}

