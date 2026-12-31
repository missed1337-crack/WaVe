import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import pkg from "./package.json" with { type: "json" };
import { contentSecurityPolicy } from "./electron/app/policy";

const src = path.resolve(import.meta.dirname, "src");
const outDir = path.resolve(import.meta.dirname, process.env.WAVE_WEB_OUT ?? "dist-web");
const worker = process.env.WAVE_WEB_PART === "worker";

/** A finger never hovers: on a phone no :hover rule matches, on a computer all of them do. */
const noHoverOnPhones: Plugin = {
  name: "wave-no-hover-on-phones",
  enforce: "post",
  generateBundle(_, bundle) {
    for (const file of Object.values(bundle)) {
      if (file.type !== "asset" || !file.fileName.endsWith(".css")) continue;
      const css = typeof file.source === "string" ? file.source : new TextDecoder().decode(file.source);
      file.source = css.replace(/:hover(?![\w-])/g, ':hover:not(:where([data-platform="android"] *))');
    }
  },
};

const START = `
<style>
  html { background: #070907; --sys-top: env(safe-area-inset-top, 0px); --sys-bottom: env(safe-area-inset-bottom, 0px); --sys-left: env(safe-area-inset-left, 0px); --sys-right: env(safe-area-inset-right, 0px); }
  /* iPhone. The line at the bottom of the screen needs less room than Safari sets aside for it. On the Home Screen a page
     opens too short by the status bar, and Safari gives it the whole screen only once <html> is that high (WebKit 301108, 313800);
     what lies inside keeps to the part that is drawn, or its lower edge would be cut off until then. A locked body can hold it back. */
  @supports (-webkit-touch-callout: none) {
    html { --sys-bottom: min(env(safe-area-inset-bottom, 0px), max(env(safe-area-inset-bottom, 0px) - 18px, 14px)); }
    @media (display-mode: standalone), (display-mode: fullscreen) {
      html:root { min-height: min(100lvh, calc(100% + env(safe-area-inset-top, 0px))); }
      html:root > body, html:root #root { height: 100dvh; }
      html:root > body { overflow: visible; }
      html:root #root { overflow: hidden; }
    }
  }
  html[data-short] { --sys-bottom: 0px; }
  html, body { overscroll-behavior: none; }
  html[data-welcome] #root { visibility: hidden; }
  #wave-start { position: fixed; inset: 0; display: grid; place-content: center; justify-items: center; gap: 18px; color: #e9ede4; font: 600 15px system-ui, sans-serif; }
  #wave-start img { width: 84px; height: 84px; border-radius: 22px; animation: wave-start 1.6s ease-in-out infinite alternate; }
  #wave-start p { margin: 0; min-height: 1.3em; }
  #wave-start button { border: 0; border-radius: 99px; padding: 12px 22px; background: #d9f5b0; color: #10150c; font: inherit; }
  @keyframes wave-start { from { opacity: .45; } }
  @media (prefers-reduced-motion: reduce) { #wave-start img { animation: none; } }
</style>`;

const page: Plugin = {
  name: "wave-web-page",
  transformIndexHtml(html) {
    const policy = contentSecurityPolicy({ wasm: true, appleMusic: true }).replace("frame-src 'none'", "frame-src 'self'");
    const meta = (attrs: Record<string, string>) => ({ tag: "meta", attrs, injectTo: "head" as const });
    const link = (attrs: Record<string, string>) => ({ tag: "link", attrs, injectTo: "head" as const });
    return {
      html: html
        .replace('content="width=device-width, initial-scale=1.0"', 'content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content"')
        .replace("</head>", `${START}</head>`)
        .replace('<div id="root"></div>', '<div id="root"><div id="wave-start"><img src="/icon-256.png" alt="WaVe"><p role="status"></p><button type="button" hidden></button></div></div>'),
      tags: [
        { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: policy }, injectTo: "head-prepend" },
        meta({ name: "description", content: "WaVe — музыка на своей волне" }),
        meta({ name: "theme-color", content: "#070907" }),
        meta({ name: "mobile-web-app-capable", content: "yes" }),
        meta({ name: "apple-mobile-web-app-capable", content: "yes" }),
        meta({ name: "apple-mobile-web-app-status-bar-style", content: "black" }),
        meta({ name: "apple-mobile-web-app-title", content: "WaVe" }),
        meta({ name: "format-detection", content: "telephone=no" }),
        link({ rel: "manifest", href: "/manifest.webmanifest" }),
        link({ rel: "apple-touch-icon", href: "/icon-256.png" }),
      ],
    };
  },
};

/** The frame has no origin, so its script lies in the page itself: nothing is fetched from inside. */
const workerPage: Plugin = {
  name: "wave-worker-page",
  enforce: "post",
  generateBundle(_, bundle) {
    const script = Object.values(bundle).find((file) => file.type === "chunk");
    if (script?.type !== "chunk") throw new Error("no worker script");
    const code = script.code.replace(/<(?=\/script|script|!--)/gi, "\\x3C");
    delete bundle[script.fileName];
    this.emitFile({ type: "asset", fileName: "worker.html", source: `<!doctype html><meta charset="utf-8"><title>WaVe</title><script>${code}</script>` });
  },
};

// The website; with WAVE_WEB_PART=worker the one script its YouTube frame runs
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version), "import.meta.env.WAVE_WEB": "true" },
  clearScreen: false,
  plugins: worker ? [workerPage] : [react(), page, noHoverOnPhones],
  publicDir: worker ? false : "web/public",
  resolve: { alias: { "@": src, ...(worker ? { fflate: "fflate/browser" } : {}) } },
  build: worker
    ? { outDir, emptyOutDir: false, lib: { entry: path.join(src, "web", "ytWorker.ts"), formats: ["iife"], name: "waveYoutubeWorker", fileName: () => "worker.js" } }
    : { outDir, emptyOutDir: true, target: ["chrome111", "firefox114", "safari16.4"] },
});
