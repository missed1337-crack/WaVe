// Draws the tray, Linux and macOS icons from the mark. Run by hand after the mark changes:
// CHROME=/path/to/chrome node scripts/desktop-icons.mjs
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const ROOT = path.resolve(import.meta.dirname, "..");
const file = (...parts) => path.join(ROOT, ...parts);
const mark = /"(M[^"]+)"/.exec(fs.readFileSync(file("src/data/look/waveMark.ts"), "utf8"))[1];
const glyph = (fill, size, view = "0 0 1024 1024") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}" width="${size}" height="${size}"><path fill="${fill}" fill-rule="evenodd" d="${mark}"/></svg>\n`;
const tile = (scale) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512"><title>WaVe</title><rect width="512" height="512" rx="112" fill="#0b0d0a"/>` +
  `<path fill="#fff" fill-rule="evenodd" transform="translate(256 256) scale(${scale}) translate(-512 -512)" d="${mark}"/></svg>\n`;

fs.writeFileSync(file("build/icons/nuvo.svg"), tile(0.34));
for (const size of [16, 32, 48]) fs.writeFileSync(file(`build/icons/nuvo-${size}.svg`), tile(0.4));
for (const target of ["build/icons/tray", "desktop/gnome-shell/nuvo-panel@nuvo.quest/icons", "desktop/plasma/quest.nuvo.panel/contents/icons"])
  fs.writeFileSync(file(target, "nuvo-symbolic.svg"), glyph("#2e3436", 16));
for (const name of ["nuvo-mark", "nuvo-mark-16"])
  fs.writeFileSync(
    file(`src/ui/icons/svg/${name}.svg`),
    `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path fill="currentColor" stroke="none" fill-rule="evenodd" transform="scale(0.0234375)" d="${mark}"/></svg>\n`,
  );

const browser = await chromium.launch({ executablePath: process.env.CHROME });
const page = await browser.newPage();
async function draw(markup, size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>*{margin:0}svg{width:${size}px;height:${size}px;display:block}</style>${markup}`);
  return page.screenshot({ omitBackground: true });
}
for (const size of [16, 22, 24, 32, 48])
  for (const [style, fill] of [["on-dark", "#ffffff"], ["on-light", "#101320"]])
    fs.writeFileSync(file(`build/icons/tray/nuvo-tray-${style}-${size}.png`), await draw(glyph(fill, size), size));

const entries = [];
for (const [type, size] of [["ic11", 32], ["ic12", 64], ["ic07", 128], ["ic13", 256], ["ic08", 256], ["ic14", 512], ["ic09", 512], ["ic10", 1024]]) {
  const png = await draw(tile(0.34), size);
  const head = Buffer.alloc(8);
  head.write(type, 0, "ascii");
  head.writeUInt32BE(png.length + 8, 4);
  entries.push(head, png);
}
await browser.close();
const body = Buffer.concat(entries);
const head = Buffer.alloc(8);
head.write("icns", 0, "ascii");
head.writeUInt32BE(body.length + 8, 4);
fs.writeFileSync(file("build/icons/nuvo.icns"), Buffer.concat([head, body]));
