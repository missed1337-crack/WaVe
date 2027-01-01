import look from "./look.json";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface TextStyle extends Box {
  fontSize: number;
  fontWeight: string;
  color: string;
  letterSpacing: string;
  lineHeight: string;
}
interface Measured {
  viewport: [number, number];
  texts: Array<TextStyle & { text: string }>;
  images: Array<Box & { radius: string }>;
}
export interface KaraokeLayout {
  scale: number;
  cover: Box & { radius: string };
  title: TextStyle;
  artist: TextStyle;
  lyrics: {
    x: number;
    width: number;
    fontSize: number;
    fontWeight?: number;
    /** Used when the user has chosen no font for the lyrics. */ font?: string;
    activeColor: string;
    inactiveColor: string;
    scrollRatio: number;
  };
}

const SIZES = look.sizes as unknown as Record<"1200" | "1100", Measured>;
const ACTIVE_COLOR = "rgb(255, 255, 255)";
const SCROLL_RATIO = 0.38;
const RIGHT_MARGIN = 56;

export function layoutFor(width: number): KaraokeLayout {
  const measured = SIZES[width >= 1150 ? "1200" : "1100"];
  const [baseWidth] = measured.viewport;
  const cover = measured.images[0];
  const under = measured.texts.filter((t) => t.y >= cover.y + cover.h && t.x < cover.x + cover.w).sort((a, b) => a.y - b.y);
  const lyricTexts = measured.texts.filter((t) => t.x > cover.x + cover.w + 24 && t.fontSize >= 24);
  const x = Math.min(...lyricTexts.map((t) => t.x));
  return {
    scale: width / baseWidth,
    cover,
    title: under[0],
    artist: under[1] ?? under[0],
    lyrics: {
      x,
      width: baseWidth - RIGHT_MARGIN - x,
      fontSize: lyricTexts[0].fontSize,
      activeColor: ACTIVE_COLOR,
      inactiveColor: lyricTexts[0].color,
      scrollRatio: SCROLL_RATIO,
    },
  };
}

export interface Desk {
  side: number;
  cover: number;
  lyrics: number;
  lines: number;
  fontSize: number;
}

/** What the window bar and the dock take from the height of the full-screen player. */
const BARS_PX = 62 + 112;
const NAME_PX = 104;
const between = (least: number, value: number, most: number) => Math.round(Math.min(most, Math.max(least, value)));

/** Cover and words for a window of any size: both grow with it, and on a very wide screen they stay together in the middle. */
export function deskFor(width: number, height: number, alone = false): Desk {
  const cover = between(200, Math.min(width * (alone ? 0.5 : 0.36), height - BARS_PX - NAME_PX), alone ? 720 : 620);
  if (alone) return { side: Math.round((width - cover) / 2), cover, lyrics: width, lines: 0, fontSize: 32 };
  const gap = between(32, width * 0.06, 130);
  const least = between(24, width * 0.055, 120);
  const lines = Math.min(860, width - least * 2 - cover - gap);
  const side = Math.max(least, Math.round((width - cover - gap - lines) / 2));
  return { side, cover, lyrics: side + cover + gap, lines, fontSize: between(26, width * 0.031, 54) };
}
