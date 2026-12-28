// The Android page in desktop Chrome with a phone's screen: the real core and the real bundles, a stand-in for the Kotlin side.
// CORE=path/to/nuvo-core DATA=folder CHROME=path/to/chrome node --max-http-header-size=131072 scripts/android-preview.mjs
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright-core";

const ROOT = path.resolve(import.meta.dirname, "..");
const ASSETS = process.env.PREVIEW_ASSETS ? path.resolve(process.env.PREVIEW_ASSETS) : path.join(ROOT, "android", "app", "src", "main", "assets");
const PORT = Number(process.env.PORT ?? 8787);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const DATA = path.resolve(process.env.DATA ?? "android-preview-data");
const TYPES = {
  html: "text/html",
  js: "text/javascript",
  css: "text/css",
  svg: "image/svg+xml",
  png: "image/png",
  webp: "image/webp",
  woff2: "font/woff2",
  json: "application/json",
  jpg: "image/jpeg",
  gif: "image/gif",
  mp4: "video/mp4",
  webm: "video/webm",
  mp3: "audio/mpeg",
  wasm: "application/wasm",
};

const token = randomBytes(32).toString("hex");
const socketPath = process.platform === "win32" ? `\\\\.\\pipe\\nuvo-preview-${process.pid}` : path.join(DATA, "core.sock");
fs.mkdirSync(DATA, { recursive: true });
const xdg = (name) => path.join(DATA, name);
const core = spawn(process.env.CORE ?? path.join(ROOT, "core", "target", "release", "nuvo-core"), [], {
  env: {
    ...process.env,
    XDG_DATA_HOME: xdg("data"),
    XDG_CACHE_HOME: xdg("cache"),
    XDG_STATE_HOME: xdg("state"),
    XDG_CONFIG_HOME: xdg("config"),
    NUVO_CORE_KEYRING_SERVICE: "nuvo-core-uitest",
    NUVO_CORE_EDITION: "plain",
    NUVO_CORE_TOKEN: token,
    NUVO_CORE_SOCKET: socketPath,
    NUVO_CORE_EXIT_ON_STDIN_EOF: "1",
  },
  stdio: ["pipe", "ignore", "inherit"],
});

const DROPPED = new Set(["host", "connection", "cookie", "origin", "referer"]);
const clean = (headers) => Object.fromEntries(Object.entries(headers).filter(([key]) => !DROPPED.has(key)));

function toCore(request, response) {
  const upstream = http.request(
    { socketPath, method: request.method, path: request.url, headers: { ...clean(request.headers), authorization: `Bearer ${token}` } },
    (answer) => {
      response.writeHead(answer.statusCode, answer.headers);
      answer.pipe(response);
    },
  );
  upstream.on("error", () => response.writeHead(503).end());
  response.on("close", () => upstream.destroy());
  request.pipe(upstream);
}

async function toWeb(request, response) {
  const [, , host, ...rest] = request.url.split("/");
  const headers = clean(request.headers);
  delete headers["accept-encoding"];
  delete headers["content-length"];
  for (const key of Object.keys(headers)) if (key.startsWith("sec-")) delete headers[key];
  if (/(youtube|googlevideo)\.com$/.test(host)) {
    headers.origin = host === "www.youtube.com" ? "https://www.youtube.com" : "https://music.youtube.com";
    headers.referer = `${headers.origin}/`;
  }
  if (headers["x-nuvo-ua"]) headers["user-agent"] = headers["x-nuvo-ua"];
  delete headers["x-nuvo-ua"];
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  try {
    const answer = await fetch(`https://${host}/${rest.join("/")}`, {
      method: request.method,
      headers,
      body: chunks.length ? Buffer.concat(chunks) : undefined,
    });
    const back = Object.fromEntries(
      [...answer.headers].filter(
        ([key]) =>
          !["content-encoding", "transfer-encoding", "connection", ...(answer.headers.has("content-encoding") ? ["content-length"] : [])].includes(key),
      ),
    );
    response.writeHead(answer.status, back);
    if (answer.body) for await (const chunk of answer.body) response.write(chunk);
    response.end();
  } catch {
    if (!response.headersSent) response.writeHead(502);
    response.end();
  }
}

/** What the app keeps for the backdrop: one file, served in ranges as a video needs it. */
const PICTURES = path.join(DATA, "wallpaper");

function pictureKind(head) {
  if (head.subarray(4, 8).toString("latin1") === "ftyp") return "mp4";
  if (head.readUInt32BE(0) === 0x1a45dfa3) return "webm";
  if (head.subarray(0, 3).toString("latin1") === "GIF") return "gif";
  if (head.readUInt32BE(0) === 0x89504e47) return "png";
  return head[0] === 0xff && head[1] === 0xd8 ? "jpg" : null;
}

async function takePicture(request, response) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  const kind = body.length > 12 ? pictureKind(body) : null;
  const answer = kind ? { ok: true, name: `${randomBytes(8).toString("hex")}.${kind}` } : { ok: false, error: "format" };
  if (answer.ok) {
    fs.rmSync(PICTURES, { recursive: true, force: true });
    fs.mkdirSync(PICTURES, { recursive: true });
    fs.writeFileSync(path.join(PICTURES, answer.name), body);
  }
  response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(answer));
}

function givePicture(request, response, pathname) {
  const file = path.join(PICTURES, path.basename(pathname));
  if (!fs.existsSync(file)) return response.writeHead(404).end();
  const { size } = fs.statSync(file);
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? "");
  const from = range ? Number(range[1]) : 0;
  const to = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  response.writeHead(range ? 206 : 200, {
    "content-type": TYPES[path.extname(file).slice(1)] ?? "application/octet-stream",
    "content-length": to - from + 1,
    "accept-ranges": "bytes",
    ...(range ? { "content-range": `bytes ${from}-${to}/${size}` } : {}),
  });
  fs.createReadStream(file, { start: from, end: to }).pipe(response);
}

http
  .createServer((request, response) => {
    const { pathname } = new URL(request.url, ORIGIN);
    if (pathname.startsWith("/v1/") || pathname === "/health") return toCore(request, response);
    if (pathname.startsWith("/x/")) return void toWeb(request, response);
    if (pathname === "/shell/wallpaper" && request.method === "POST") return void takePicture(request, response);
    if (pathname.startsWith("/wallpaper/")) return givePicture(request, response, pathname);
    const file = path.join(ASSETS, "www", pathname === "/" ? "index.html" : pathname);
    if (!file.startsWith(ASSETS) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return response.writeHead(404).end();
    response.writeHead(200, { "content-type": TYPES[path.extname(file).slice(1)] ?? "application/octet-stream", "cache-control": "no-store" });
    fs.createReadStream(file).pipe(response);
  })
  .listen(PORT, "127.0.0.1");

const context = await chromium.launchPersistentContext(path.join(DATA, "chrome"), {
  executablePath: process.env.CHROME,
  headless: process.env.SHOW !== "1",
  viewport: { width: Number(process.env.WIDTH ?? 360), height: Number(process.env.HEIGHT ?? 780) },
  deviceScaleFactor: 2,
  hasTouch: true,
  isMobile: true,
  serviceWorkers: "block",
  locale: process.env.LOCALE ?? "ru-RU",
  args: ["--mute-audio", "--autoplay-policy=no-user-gesture-required", `--remote-debugging-port=${process.env.CDP ?? 9333}`],
  ignoreDefaultArgs: ["--enable-automation"],
});
// Android sends the WebView's own name; the app replaces it the same way (Page.browserAgent)
let worker = null;
const emit = (page, name, message) =>
  page.evaluate(([name, text]) => window[name]?.onmessage?.({ data: text }), [name, JSON.stringify(message)]).catch(() => undefined);
const main = context.pages()[0] ?? (await context.newPage());

const ANSWERS = {
  "proxy.get": { mode: "direct", inForce: null },
  "core.status": "ready",
  "link.take": null,
  "cache.usage": { httpCacheBytes: 0, codeCacheBytes: 0, localStorageBytes: 0, indexedDbBytes: 0, serviceWorkerBytes: 0, blobBytes: 0, path: "" },
  "cache.clear": true,
  "fonts.list": { ok: true, families: ["Roboto"] },
};

// a stand-in for the page where the user signed in to VK; SoundCloud's sign-in stays shut
const SONGS = [
  ["Кино", "Группа крови", 285],
  ["Земфира", "Искала", 214],
  ["Daft Punk", "Get Lucky", 369],
  ["Сплин", "Выхода нет", 227],
  ["The Weeknd", "Blinding Lights", 200],
].map(([artist, title, duration], id) => ({ id, owner_id: 1, artist, title, duration }));
const LISTS = [
  { id: 1, owner_id: 1, title: "В дорогу", count: 3 },
  { id: 2, owner_id: 1, title: "Для тренировки и очень длинного названия, которое не помещается в строку", count: 2 },
];
function accountCall({ path: method, params }) {
  if (method === "users.get") return [{ id: 1, first_name: "Проверка", last_name: "Экрана" }];
  if (method === "audio.getPlaylists") return { count: LISTS.length, items: LISTS };
  const list = LISTS.find((item) => String(item.id) === params.playlist_id);
  const songs = list ? SONGS.slice(0, list.count) : SONGS;
  return { count: songs.length, items: songs.slice(Number(params.offset ?? 0)).slice(0, Number(params.count)) };
}

async function openWorker(contentsId) {
  await worker?.page.close().catch(() => undefined);
  const page = await context.newPage();
  worker = { contentsId, page };
  await page.route("https://www.youtube.com/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/robots.txt")
      return route.fulfill({ contentType: "text/html", body: '<!doctype html><meta charset="utf-8"><script src="/nuvo-worker.js"></script>' });
    if (url.pathname === "/nuvo-worker.js") return route.fulfill({ contentType: "text/javascript", path: path.join(ASSETS, "worker", "yt-worker.js") });
    const agent = route.request().headers()["x-nuvo-ua"];
    if (!agent) return route.continue();
    const answer = await fetch(url, { headers: { "user-agent": agent } });
    return route.fulfill({ status: answer.status, contentType: "text/html", body: await answer.text() });
  });
  await page
    .goto("https://www.youtube.com/robots.txt")
    .catch((error) => emit(main, "nuvoNative", { event: "worker.failed", payload: { contentsId, reason: String(error) } }));
}

await context.exposeBinding("nuvoPost", async ({ page }, name, text) => {
  const { id, op, args } = JSON.parse(text);
  if (name === "nuvoWorker") {
    if (op === "hello") return emit(main, "nuvoNative", { event: "worker.hello", payload: { contentsId: worker.contentsId } });
    if (op === "done") return emit(main, "nuvoNative", { event: "worker.done", payload: { contentsId: worker.contentsId, message: args } });
    if (op === "script") return emit(page, "nuvoWorker", { id, value: await (await fetch(args.url)).text() });
    return;
  }
  if (op === "worker.open") return openWorker(args.contentsId);
  if (op === "worker.job") return emit(worker.page, "nuvoWorker", { event: "job", payload: args.job });
  if (op === "worker.close") return worker?.contentsId === args.contentsId ? worker.page.close() : undefined;
  if (op !== "storage.save" && op !== "player.state") console.log("->", op, JSON.stringify(args)?.slice(0, 200));
  if (op === "account.open") return emit(page, "nuvoNative", { id, value: args.service === "vk" ? "signed-in" : "closed" });
  if (op === "account.call") return emit(page, "nuvoNative", { id, value: { ok: true, value: accountCall(args) } });
  if (id) await emit(page, "nuvoNative", { id, value: ANSWERS[op] ?? null });
});
await context.addInitScript((origin) => {
  const name = location.origin === origin ? "nuvoNative" : location.origin === "https://www.youtube.com" ? "nuvoWorker" : null;
  if (name) window[name] = { onmessage: null, postMessage: (text) => void window.nuvoPost(name, text) };
  if (name !== "nuvoNative") return;
  // what MainActivity.onInsets sends on a phone with gesture navigation
  document.addEventListener("DOMContentLoaded", () => {
    const { style } = document.documentElement;
    for (const [side, size] of [
      ["top", 32],
      ["bottom", 20],
      ["left", 0],
      ["right", 0],
    ])
      style.setProperty(`--sys-${side}`, `${size}px`);
  });
}, ORIGIN);
main.on("console", (message) => console.log(`[${message.type()}]`, message.text().slice(0, 400)));
main.on("pageerror", (error) => console.log("[pageerror]", error.message));
await main.goto(`${ORIGIN}/`);
console.log("ready", ORIGIN);
const stop = () => {
  core.stdin.end();
  void context.close().finally(() => process.exit(0));
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
context.on("close", () => process.exit(0));
