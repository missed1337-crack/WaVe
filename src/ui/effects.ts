import { useEffect, useSyncExternalStore } from "react";
import { create } from "zustand";

export type FrameCap = 15 | 30 | 60;
export const FRAME_CAPS: readonly FrameCap[] = [60, 30, 15];

const KEY = "nuvo.effects";
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

export type Look = "auto" | "visuals" | "performance";
export const LOOKS: readonly Look[] = ["auto", "visuals", "performance"];

/** How much moves for show: icons, pages that arrive, covers. */
export type Motion = "none" | "little" | "usual" | "lots";
export const MOTIONS: readonly Motion[] = ["none", "little", "usual", "lots"];

interface Stored {
  motion: Motion;
  fps: FrameCap;
  look: Look;
  lookAsked: boolean;
}

interface EffectsState extends Stored {
  setMotion(motion: Motion): void;
  setFps(fps: FrameCap): void;
  setLook(look: Look): void;
  previewLook(look: Look): void;
  skipLook(): void;
}

function stored(): Stored {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Record<keyof Stored | "reduce", unknown>>;
    return {
      // «Less effects» was a switch of its own before 2.3
      motion: raw.reduce === true ? "none" : MOTIONS.includes(raw.motion as Motion) ? (raw.motion as Motion) : "usual",
      fps: FRAME_CAPS.includes(raw.fps as FrameCap) ? (raw.fps as FrameCap) : 15,
      look: LOOKS.includes(raw.look as Look) ? (raw.look as Look) : "auto",
      lookAsked: raw.lookAsked === true,
    };
  } catch {
    return { motion: "usual", fps: 15, look: "auto", lookAsked: false };
  }
}

function keep(state: Stored): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {}
}

export const useEffectsStore = create<EffectsState>((set, get) => {
  const save = (change: Partial<Stored>) => {
    set(change);
    const { motion, fps, look, lookAsked } = get();
    keep({ motion, fps, look, lookAsked });
  };
  return {
    ...stored(),
    setMotion: (motion) => save({ motion }),
    setFps: (fps) => save({ fps }),
    setLook: (look) => save({ look, lookAsked: true }),
    previewLook: (look) => set({ look }),
    skipLook: () => save({ lookAsked: true }),
  };
});

let strong: boolean | null = null;

// a GPU that runs WebGL only in software fails the caveat check, so it counts as weak whatever the core count
export function strongHardware(): boolean {
  strong ??=
    (navigator.hardwareConcurrency ?? 0) >= 8 &&
    typeof document !== "undefined" &&
    document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true }) !== null;
  return strong;
}

export function useVisualQuality(): "visuals" | "performance" {
  const look = useEffectsStore((state) => state.look);
  if (look !== "auto") return look;
  return strongHardware() ? "visuals" : "performance";
}

function watchSystem(listener: () => void): () => void {
  if (typeof matchMedia !== "function") return () => undefined;
  const query = matchMedia(REDUCED_MOTION);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

const systemReduced = () => typeof matchMedia === "function" && matchMedia(REDUCED_MOTION).matches;

export function useReducedEffects(): boolean {
  const system = useSyncExternalStore(watchSystem, systemReduced, () => false);
  return useEffectsStore((state) => state.motion === "none") || system;
}

export function reducedEffectsNow(): boolean {
  return motionNow() === "none";
}

/** The amount of motion that is really allowed now. */
export function motionNow(): Motion {
  return systemReduced() ? "none" : useEffectsStore.getState().motion;
}

export function useEffectsMark(): boolean {
  const motion = useEffectsStore((state) => state.motion);
  useEffect(() => {
    document.documentElement.toggleAttribute("data-reduce-effects", motion === "none");
    document.documentElement.dataset.motion = motion;
  }, [motion]);
  return useReducedEffects();
}
