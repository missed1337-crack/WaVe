// Draws the Android launcher icon from src/wave.png and the shade's glyphs from src/ui/icons/svg.
// Run by hand after an icon changes: CHROME=/path/to/chrome node scripts/android-icons.mjs
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const ROOT = path.resolve(import.meta.dirname, "..");
const RES = path.join(ROOT, "android", "app", "src", "main", "res");
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const svg = (name) => fs.readFileSync(path.join(ROOT, "src", "ui", "icons", "svg", `${name}.svg`), "utf8");
const write = (file, text) => {
  fs.mkdirSync(path.dirname(path.join(RES, file)), { recursive: true });
  fs.writeFileSync(path.join(RES, file), text);
};

const image = fs.readFileSync(path.join(ROOT, "src", "wave.png")).toString("base64");
const artwork = (box) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}"><image width="1024" height="1024" href="data:image/png;base64,${image}"/></svg>`;
const source = artwork("0 0 1024 1024");
const layer = artwork("-448 -448 1920 1920");

const browser = await chromium.launch({ executablePath: process.env.CHROME });
const page = await browser.newPage();
async function draw(markup, size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>*{margin:0}svg{width:${size}px;height:${size}px;display:block}</style>${markup}`);
  return page.screenshot({ omitBackground: true });
}
for (const [density, scale] of Object.entries(DENSITIES)) {
  write(`mipmap-${density}/ic_launcher_layer.png`, await draw(layer, 108 * scale));
  write(`mipmap-${density}/ic_launcher.png`, await draw(source, 48 * scale));
}
await browser.close();

write(
  "mipmap-anydpi-v26/ic_launcher.xml",
  `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@android:color/transparent" />
    <foreground android:drawable="@mipmap/ic_launcher_layer" />
    <monochrome android:drawable="@drawable/ic_launcher_mono" />
</adaptive-icon>
`,
);

const vector = (body, box = 24, size = 24) =>
  `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="${size}dp" android:height="${size}dp" android:viewportWidth="${box}" android:viewportHeight="${box}">
${body}
</vector>
`;
const fill = (d, extra = "") => `    <path android:fillColor="#FFFFFFFF"${extra} android:pathData="${d}" />`;
const round = (width) => ` android:strokeColor="#FFFFFFFF" android:strokeWidth="${width}" android:strokeLineJoin="round" android:strokeLineCap="round"`;
const paths = (name) => [...svg(name).matchAll(/<path[^>]* d="([^"]+)"/g)].map((match) => match[1]);
const bars = (name) =>
  [...svg(name).matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="([\d.]+)"/g)].map((match) => {
    const [x, y, w, h, r] = match.slice(1).map(Number);
    return `M${x + r},${y}h${(w - 2 * r).toFixed(2)}a${r},${r} 0 0 1 ${r},${r}v${(h - 2 * r).toFixed(2)}a${r},${r} 0 0 1 ${-r},${r}h${(2 * r - w).toFixed(2)}a${r},${r} 0 0 1 ${-r},${-r}v${(2 * r - h).toFixed(2)}a${r},${r} 0 0 1 ${r},${-r}z`;
  });

for (const [name, width] of [
  ["play", 1.6],
  ["previous", 1.4],
  ["next", 1.4],
  ["pause", 0],
  ["liked", 2],
]) {
  write(`drawable/ic_${name}.xml`, vector([...paths(name).map((d) => fill(d, round(width))), ...bars(name).map((d) => fill(d))].join("\n")));
}
write(
  "drawable/ic_like.xml",
  vector(
    paths("like")
      .map((d) => `    <path${round(2)} android:pathData="${d}" />`)
      .join("\n"),
  ),
);

// WaVe silhouette without bitmap noise at status-bar sizes.
const mark = "M0,459 C0,271 163,127 347,127 C471,127 601,205 601,296 C601,365 530,411 451,367 C403,340 371,321 331,321 C251,321 193,373 193,446 C193,521 247,571 319,571 C429,571 550,447 659,447 C728,447 769,492 769,541 C769,600 671,556 671,629 C671,680 737,703 798,703 L927,703 C981,703 1024,746 1024,800 C1024,854 981,897 927,897 L607,897 C554,897 511,854 511,800 C511,759 482,737 442,737 C367,737 303,805 229,805 C126,805 0,615 0,459 Z";
const placed = (scale, x, y) => `    <group android:scaleX="${scale}" android:scaleY="${scale}" android:translateX="${x}" android:translateY="${y}">
    ${fill(mark, ' android:fillType="evenOdd"')}
    </group>`;
write("drawable/ic_notification.xml", vector(placed(0.021484375, 1, 1)));
write("drawable/ic_launcher_mono.xml", vector(placed(0.05625, 25.2, 25.2), 108, 108));
