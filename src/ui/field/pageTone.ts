import { useEffect } from "react";

type Rgb = readonly [number, number, number];

const SAMPLE_PX = 24;
/** What a grey pixel counts for beside a coloured one: a small patch of colour still tints a grey picture. */
const GREY_WEIGHT = 0.2;

/** The colour a picture leaves behind once it is blurred, leaning to its more colourful parts. */
export function toneOf(pixels: ArrayLike<number>): Rgb | null {
  const sums = [0, 0, 0];
  let total = 0;
  for (let at = 0; at + 3 < pixels.length; at += 4) {
    if (pixels[at + 3] < 128) continue;
    const rgb = [pixels[at], pixels[at + 1], pixels[at + 2]];
    const top = Math.max(...rgb);
    const weight = GREY_WEIGHT + (top === 0 ? 0 : (top - Math.min(...rgb)) / top);
    rgb.forEach((value, channel) => (sums[channel] += value * weight));
    total += weight;
  }
  return total === 0 ? null : (sums.map((sum) => Math.round(sum / total)) as unknown as Rgb);
}

export function toneOfPicture(picture: HTMLImageElement | HTMLVideoElement): Rgb | null {
  const [width, height] = picture instanceof HTMLVideoElement ? [picture.videoWidth, picture.videoHeight] : [picture.naturalWidth, picture.naturalHeight];
  if (!width || !height) return null;
  const canvas = Object.assign(document.createElement("canvas"), { width: SAMPLE_PX, height: SAMPLE_PX });
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  try {
    context.drawImage(picture, 0, 0, SAMPLE_PX, SAMPLE_PX);
    return toneOf(context.getImageData(0, 0, SAMPLE_PX, SAMPLE_PX).data);
  } catch {
    return null;
  }
}

/** A frame a little into the video: the very first one is often black. Returns what stops the reading. */
export function readVideoTone(src: string, found: (tone: Rgb | null) => void): () => void {
  const video = Object.assign(document.createElement("video"), { crossOrigin: "anonymous", muted: true, preload: "auto" });
  const stop = () => {
    video.onloadeddata = video.onseeked = video.onerror = null;
    video.removeAttribute("src");
    video.load();
  };
  video.onloadeddata = () => {
    video.onseeked = () => {
      found(toneOfPicture(video));
      stop();
    };
    video.currentTime = Math.min(1, (Number.isFinite(video.duration) ? video.duration : 0) / 2);
  };
  video.onerror = () => stop();
  video.src = src;
  return stop;
}

/** Menus and windows take their glass from what lies behind the page: --page-tone in tokens.css. */
export function setPageTone(tone: readonly number[] | null): void {
  const root = document.documentElement;
  if (tone) root.style.setProperty("--page-tone", `rgb(${tone.join(" ")})`);
  else root.style.removeProperty("--page-tone");
  root.toggleAttribute("data-tone", tone !== null);
}

export function usePageTone(tone: readonly number[] | null): void {
  const key = tone?.join(" ") ?? "";
  useEffect(() => {
    setPageTone(key ? key.split(" ").map(Number) : null);
  }, [key]);
  useEffect(() => () => setPageTone(null), []);
}
