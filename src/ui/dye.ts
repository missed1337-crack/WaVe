// The colours of the interface are taken from the cover that plays, through OKLCH so that equal steps look equal.

export type Rgb = readonly [number, number, number];

export interface Lch {
  l: number;
  c: number;
  h: number;
}

const toLinear = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const toGamma = (value: number) => (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055);

/** Channels 0-1. */
export function toLch([red, green, blue]: Rgb): Lch {
  const [r, g, b] = [toLinear(red), toLinear(green), toLinear(blue)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, c: Math.hypot(a, bb), h: (Math.atan2(bb, a) * 180) / Math.PI };
}

function raw({ l, c, h }: Lch): number[] {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const x = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const y = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const z = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z,
    -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z,
    -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z,
  ];
}

/** The nearest colour a screen can show: the hue and the lightness stay, the strength gives way. */
export function fromLch(colour: Lch): Rgb {
  let strength = colour.c;
  let channels = raw(colour);
  for (let step = 0; step < 24 && channels.some((value) => value < -0.0005 || value > 1.0005); step += 1) {
    strength *= 0.9;
    channels = raw({ ...colour, c: strength });
  }
  return channels.map((value) => Math.min(1, Math.max(0, toGamma(Math.min(1, Math.max(0, value)))))) as unknown as Rgb;
}

export const css = (colour: Rgb): string => `rgb(${colour.map((value) => Math.round(value * 255)).join(", ")})`;

export type Ground = "cover" | "black" | "light";

export interface Dye {
  /** The page. */
  ground: Rgb;
  panel: Rgb;
  raise: Rgb;
  ink: Rgb;
  soft: Rgb;
  /** The one bright colour: what is chosen, what is played. */
  thread: Rgb;
  /** The woven label and the printed edge. */
  pale: Rgb;
  deep: Rgb;
  /** The cloth while its cover is on the way. */
  cloth: Rgb;
}

/** Madder red: the cloth before any song. */
export const MADDER: Lch = { l: 0.44, c: 0.17, h: 21 };

const GREY = 0.028;

export function dyeOf(source: Lch, ground: Ground): Dye {
  const grey = source.c < GREY;
  const c = grey ? 0 : source.c;
  const h = source.h;
  const of = (l: number, most: number, share: number) => fromLch({ l, c: Math.min(most, c * share), h });
  const cloth = of(Math.min(0.5, Math.max(0.3, source.l)), 0.2, 1);
  if (ground === "light") {
    return {
      ground: of(0.925, 0.03, 0.22),
      panel: of(0.968, 0.016, 0.12),
      raise: of(0.99, 0.008, 0.06),
      ink: of(0.2, 0.05, 0.35),
      soft: of(0.44, 0.05, 0.35),
      thread: grey ? of(0.3, 0, 0) : of(0.5, 0.19, 1.2),
      pale: of(0.985, 0.012, 0.1),
      deep: of(0.24, 0.09, 0.6),
      cloth,
    };
  }
  const black = ground === "black";
  return {
    ground: black ? [0, 0, 0] : of(0.158, 0.05, 0.36),
    panel: of(black ? 0.15 : 0.215, black ? 0.03 : 0.062, 0.42),
    raise: of(black ? 0.215 : 0.285, black ? 0.045 : 0.08, 0.5),
    ink: of(0.965, 0.016, 0.12),
    soft: of(0.745, 0.035, 0.25),
    thread: grey ? of(0.93, 0, 0) : of(0.8, 0.165, 1.15),
    pale: of(0.925, 0.05, 0.3),
    deep: of(0.215, 0.085, 0.6),
    cloth,
  };
}

const HUES = 18;

/** The colour a cover is dyed with: the strongest hue in it, or its grey. Pixels are RGBA bytes. */
export function sourceOf(pixels: ArrayLike<number>): Lch {
  const bins = Array.from({ length: HUES }, () => ({ weight: 0, rgb: [0, 0, 0] }));
  const all = { weight: 0, rgb: [0, 0, 0] };
  for (let at = 0; at + 3 < pixels.length; at += 4) {
    if (pixels[at + 3] < 128) continue;
    const rgb = [pixels[at] / 255, pixels[at + 1] / 255, pixels[at + 2] / 255] as const;
    const { l, c, h } = toLch(rgb);
    all.weight += 1;
    rgb.forEach((value, index) => (all.rgb[index] += value));
    if (c < 0.035 || l < 0.16) continue;
    const bin = bins[Math.floor((((h % 360) + 360) % 360) / (360 / HUES)) % HUES];
    const weight = c * c * Math.min(1, l * 1.6);
    bin.weight += weight;
    rgb.forEach((value, index) => (bin.rgb[index] += value * weight));
  }
  if (all.weight === 0) return MADDER;
  const best = bins.reduce((top, bin) => (bin.weight > top.weight ? bin : top));
  // a few bright pixels on a grey cover do not dye it
  const from = best.weight > all.weight * 0.0004 ? best : all;
  return toLch(from.rgb.map((value) => value / from.weight) as unknown as Rgb);
}
