import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import pkg from "./package.json" with { type: "json" };
import { ACCOUNT_SCRIPT } from "./src/accounts/pageScript";
import { v3CspPlugin } from "./vite.v3";

const assets = path.resolve(import.meta.dirname, "android", "app", "src", "main", "assets");
const src = path.resolve(import.meta.dirname, "src");
const worker = process.env.NUVO_ANDROID_PART === "worker";

/**
 * A finger never hovers, yet the WebView keeps :hover on whatever was tapped last, so a button stays lit until
 * the next tap. In the phone's page no :hover rule matches; the rest of the selector keeps its weight.
 */
const noHover: Plugin = {
  name: "nuvo-no-hover",
  enforce: "post",
  generateBundle(_, bundle) {
    for (const file of Object.values(bundle)) {
      if (file.type !== "asset" || !file.fileName.endsWith(".css")) continue;
      const css = typeof file.source === "string" ? file.source : new TextDecoder().decode(file.source);
      file.source = css.replace(/:hover(?![\w-])/g, ":hover:not(*)");
    }
  },
};

/** What Accounts.kt runs in a service's own page after the user signed in there. */
const accountScript: Plugin = {
  name: "nuvo-account-script",
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "accounts.js", source: ACCOUNT_SCRIPT });
  },
};

// The page for android/, and with NUVO_ANDROID_PART=worker the one script its YouTube WebView runs
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  clearScreen: false,
  plugins: worker ? [accountScript] : [react(), v3CspPlugin(), noHover],
  publicDir: worker ? false : "public",
  resolve: { alias: { "@": src, ...(worker ? { fflate: "fflate/browser" } : {}) } },
  build: worker
    ? {
        outDir: path.join(assets, "worker"),
        emptyOutDir: true,
        lib: { entry: path.join(src, "android", "ytWorker.ts"), formats: ["iife"], name: "nuvoYoutubeWorker", fileName: () => "yt-worker.js" },
      }
    : { outDir: path.join(assets, "www"), emptyOutDir: true },
});
