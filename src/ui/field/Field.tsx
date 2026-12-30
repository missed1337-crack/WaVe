import { liveUrl, phone } from "../ports/platform";
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type JSX } from "react";
import { usePageBackdropStore } from "../ports/backdrop";
import { useCoverSrc } from "../ports/covers";
import { usePlayingCover } from "../ports/player";
import { useCustomizationStore, wallpaperKind } from "../ports/settings";
import { isWindowVisible, onWindowVisibilityChange } from "../ports/window";
import { HALFTONE, useLook } from "../ports/theme";
import { Banner } from "./Banner";
import { FloatingInk } from "./FloatingInk";
import { readVideoTone, setPageTone, toneOfPicture, usePageTone } from "./pageTone";
import { FLOOR_BLUR, dimFloor, sampleCells, setWallpaperCells, useWallpaperCells } from "./wallpaperTone";
import { useCalmStore } from "./calm";
import { DotField } from "./DotField";
import { Sky } from "./Sky";
import { useEffectsStore, useReducedEffects } from "../effects";
import { BetaSky } from "../beta/BetaSky";
import { useBeta, usePure } from "../shell/interfaceMode";
import styles from "./Field.module.css";

const FADE_MS = 380;
const FILL_DARKEN = 0.38;
const SAMPLE_WIDTH = 16;
const FOOT_SHARE = 0.08;

type Rgb = readonly number[];

function footRow(picture: HTMLImageElement): Uint8ClampedArray | null {
  const { naturalWidth: width, naturalHeight: height } = picture;
  if (!width || !height) return null;
  const sampler = Object.assign(document.createElement("canvas"), { width: SAMPLE_WIDTH, height: 1 }).getContext("2d", { willReadFrequently: true });
  if (!sampler) return null;
  const footHeight = Math.max(1, height * FOOT_SHARE);
  try {
    sampler.drawImage(picture, 0, height - footHeight, width, footHeight, 0, 0, SAMPLE_WIDTH, 1);
    return sampler.getImageData(0, 0, SAMPLE_WIDTH, 1).data;
  } catch {
    return null;
  }
}

function darkenedMean(row: Uint8ClampedArray): Rgb {
  const totals = [0, 0, 0, 0];
  row.forEach((byte, offset) => {
    totals[offset % 4] += byte;
  });
  return totals.slice(0, 3).map((total) => Math.round((total / SAMPLE_WIDTH) * FILL_DARKEN));
}

export function Field(): JSX.Element {
  const look = useLook();
  const wallpaper = useCustomizationStore((s) => s.backgroundImage && liveUrl(s.backgroundImage));
  const coverGlow = useCustomizationStore((s) => s.coverGlow);
  const dots = useCustomizationStore((s) => (s.dots === "auto" ? s.preset === HALFTONE : s.dots === "always"));
  const calm = useCalmStore((s) => s.count > 0);
  const reduced = useReducedEffects();
  const pageCover = usePageBackdropStore((s) => s.coverUrl);
  const options = usePageBackdropStore((s) => s.options);
  const playing = usePlayingCover();
  const sky = options?.sky;
  const cover = useCoverSrc(coverGlow && !calm && (sky || !reduced) ? (pageCover ?? (playing || undefined)) : undefined);
  const dark = look.mode === "dark";
  const beta = useBeta();
  // the system design has a plain page; only an artist brings a photo
  const pure = usePure();
  const dotted = dots && !wallpaper && !beta && !pure;
  return (
    <div className={styles.field} aria-hidden="true" data-mode={look.mode} data-dotted={dotted ? "" : undefined}>
      <FloatingInk />
      {wallpaper ? (
        <Wallpaper src={wallpaper} />
      ) : beta && !sky && !options?.banner && !options?.portrait ? (
        <BetaSky />
      ) : cover && !pure ? (
        <>
          {reduced ? null : <Backdrop src={cover} dark={dark} blur={options?.blur ?? 32} dim={options?.dim ?? 0} tall={sky !== undefined} toned={!dotted} />}
          {sky && !dotted ? <Sky cover={cover} mode={sky} dark={dark} /> : null}
        </>
      ) : null}
      {dots && !beta && !pure ? <DotField dark={dark} /> : null}
      {options?.banner ? <Banner key={options.banner} src={options.banner} portrait={false} /> : null}
      {options?.portrait ? <Banner key={options.portrait} src={options.portrait} portrait /> : null}
    </div>
  );
}

// Generations only grow, so a cover that comes back still gets a fresh element
type CoverLayer = { generation: number; src: string };

const COVER_IMG = { alt: "", crossOrigin: "anonymous", draggable: false, decoding: "async" } as const;

function Backdrop({ src, dark, blur, dim, tall, toned }: { src: string; dark: boolean; blur: number; dim: number; tall: boolean; toned: boolean }) {
  const [stack, setStack] = useState<CoverLayer[]>([{ generation: 0, src }]);
  const [visible, setVisible] = useState(-1);
  const [foot, setFoot] = useState<Rgb | null>(null);
  const top = stack[stack.length - 1];
  // under the dots the page keeps the theme's own colour
  usePageTone(toned ? foot : null);

  if (top.src !== src) setStack([top, { generation: top.generation + 1, src }]);

  const reveal = (layer: CoverLayer, picture: HTMLImageElement) => {
    if (layer.generation !== top.generation) return;
    const row = footRow(picture);
    setFoot(row ? darkenedMean(row) : null);
    setVisible(layer.generation);
    window.setTimeout(() => setStack((now) => now.filter((kept) => kept.generation >= layer.generation)), FADE_MS + 60);
  };

  // the cover's colour is mixed into the theme's own field, so every preset still shows under the glow
  const tint = foot ? `color-mix(in oklab, rgb(${foot.join(" ")}) ${dark ? 40 : 30}%, var(--n-deep))` : undefined;
  const filter = `blur(${blur}px) saturate(${dark ? 130 : 170}%)`;

  return (
    <div className={styles.backdrop} style={{ backgroundColor: tint }}>
      <div className={styles.cover} data-tall={tall ? "" : undefined} style={{ "--blur": `${blur}px` } as CSSProperties}>
        {stack.map((layer) => (
          <img
            {...COVER_IMG}
            key={layer.generation}
            src={layer.src}
            style={{ filter }}
            data-shown={visible === layer.generation ? "" : undefined}
            onLoad={(event) => reveal(layer, event.currentTarget)}
          />
        ))}
        {dark && dim > 0 ? <div className={styles.dim} style={{ opacity: dim }} /> : null}
      </div>
      {dark ? null : <div className={styles.veil} />}
    </div>
  );
}

export function useDimFloor(): number {
  const cells = useWallpaperCells();
  return dimFloor(cells, useLook().mode === "dark");
}

/** Until the wallpaper is read, or if it cannot be: grey glass, which suits any of them. */
const NO_TONE = [96, 96, 98];

function useWallpaperSample(src: string): void {
  useEffect(() => {
    if (wallpaperKind(src) === "video") {
      setWallpaperCells(null);
      setPageTone(NO_TONE);
      const stop = readVideoTone(src, (tone) => setPageTone(tone ?? NO_TONE));
      return () => {
        stop();
        setPageTone(null);
      };
    }
    let live = true;
    const picture = new Image();
    picture.crossOrigin = "anonymous";
    picture.addEventListener("load", () => {
      if (!live) return;
      setWallpaperCells(sampleCells(picture));
      setPageTone(toneOfPicture(picture) ?? NO_TONE);
    });
    picture.src = src;
    return () => {
      live = false;
      setWallpaperCells(null);
      setPageTone(null);
    };
  }, [src]);
}

function Wallpaper({ src }: { src: string }) {
  useWallpaperSample(src);
  const floor = useDimFloor();
  const blur = Math.max(
    useCustomizationStore((s) => s.backgroundBlur),
    floor > 0 ? FLOOR_BLUR : 0,
  );
  const dim = Math.max(
    useCustomizationStore((s) => s.backgroundDim),
    floor,
  );
  const fit = useCustomizationStore((s) => s.backgroundFit);
  const visible = useSyncExternalStore(onWindowVisibilityChange, isWindowVisible);
  const systemReduced = useReducedEffects();
  const asked = useEffectsStore((state) => state.reduce);
  // a phone's battery saver asks every page for less motion, and the video the user picked would stand still
  const reduced = phone ? asked : systemReduced;
  // the picture overhangs by two blur radii so the blur never fades its own edges
  const style: CSSProperties = {
    inset: -blur * 2,
    width: `calc(100% + ${blur * 4}px)`,
    height: `calc(100% + ${blur * 4}px)`,
    objectFit: fit,
    filter: blur > 0 ? `blur(${blur}px)` : undefined,
  };
  return (
    <>
      <WallpaperMedia src={src} moving={visible && !reduced} className={styles.wallpaper} style={style} />
      {dim > 0 && <div className={styles.wash} style={{ opacity: dim / 100 }} />}
    </>
  );
}

export function WallpaperMedia(props: { src: string; moving: boolean; className?: string; style?: CSSProperties; onError?(): void }): JSX.Element {
  const { src: stored, moving, ...rest } = props;
  const src = liveUrl(stored);
  const kind = wallpaperKind(src);
  if (kind === "video") return <Video src={src} playing={moving} {...rest} />;
  if (kind === "gif" && !moving) return <Still src={src} {...rest} />;
  return <img {...rest} src={src} alt="" draggable={false} decoding="async" />;
}

function Video({ src, playing, onError, ...rest }: { src: string; playing: boolean; className?: string; style?: CSSProperties; onError?(): void }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const follow = () => {
      if (playing) video.play().catch(() => undefined);
      else {
        video.pause();
        // a video that has never played has no picture on Android until it is moved to one
        if (phone && video.currentTime === 0 && video.readyState > 0) video.currentTime = 0.01;
      }
    };
    follow();
    // the first try can come before the file is there
    video.addEventListener("loadedmetadata", follow);
    video.addEventListener("canplay", follow);
    return () => {
      video.removeEventListener("loadedmetadata", follow);
      video.removeEventListener("canplay", follow);
    };
  }, [playing, src]);
  return <video {...rest} ref={ref} src={src} muted loop playsInline preload="auto" disablePictureInPicture disableRemotePlayback onError={onError} />;
}

function Still({ src, ...rest }: { src: string; className?: string; style?: CSSProperties; onError?(): void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let live = true;
    const picture = new Image();
    picture.addEventListener("load", () => {
      const canvas = ref.current;
      if (!live || !canvas) return;
      canvas.width = picture.naturalWidth;
      canvas.height = picture.naturalHeight;
      canvas.getContext("2d")?.drawImage(picture, 0, 0);
    });
    picture.src = src;
    return () => {
      live = false;
    };
  }, [src]);
  return <canvas {...rest} ref={ref} />;
}
