import { create } from "zustand";
import { SCENE_IDS, type SceneId } from "./sceneShader";

/** The wave of the usual design stays one of the pictures. */
export const PICTURES = ["wave", ...SCENE_IDS] as const;
export type Picture = "wave" | SceneId;

export const GLOWS = { moon: null, blue: "#1d7dff", blood: "#ff1f3d", toxic: "#7dff2a", gold: "#ffb02e", violet: "#9a4dff" } as const;
/** Moonlight has no colour of its own; its controls are a cool white. */
export const MOON = "#c9cdd8";
export type Glow = keyof typeof GLOWS;
export const GLOW_IDS = Object.keys(GLOWS) as Glow[];

/** The dots that fly from under a press and the petals after a like. */
export const SPARKS = ["off", "few", "usual"] as const;
export type Sparks = (typeof SPARKS)[number];

/** The dust that gathers into the figures and the covers. */
export const DUSTS = ["off", "few", "usual"] as const;
export type Dust = (typeof DUSTS)[number];

interface BetaLook {
  picture: Picture;
  glow: Glow;
  sparks: Sparks;
  dust: Dust;
}

const KEY = "wave.beta";
const DEFAULTS: BetaLook = { picture: "columns", glow: "moon", sparks: "usual", dust: "usual" };

function kept(): BetaLook {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<BetaLook>;
    return {
      picture: PICTURES.includes(raw.picture as Picture) ? (raw.picture as Picture) : DEFAULTS.picture,
      glow: GLOW_IDS.includes(raw.glow as Glow) ? (raw.glow as Glow) : DEFAULTS.glow,
      sparks: SPARKS.includes(raw.sparks as Sparks) ? (raw.sparks as Sparks) : DEFAULTS.sparks,
      dust: DUSTS.includes(raw.dust as Dust) ? (raw.dust as Dust) : DEFAULTS.dust,
    };
  } catch {
    return DEFAULTS;
  }
}

export const useBetaLook = create<BetaLook>(kept);

export function chooseBeta(change: Partial<BetaLook>): void {
  useBetaLook.setState(change);
  try {
    localStorage.setItem(KEY, JSON.stringify(useBetaLook.getState()));
  } catch {
    /* Session only */
  }
}

export const resetBeta = (): void => chooseBeta(DEFAULTS);
