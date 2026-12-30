import { create } from "zustand";
import { useSync } from "../ports/sync";
import { SCENE_IDS, type SceneId } from "./sceneShader";

/** Two kinds of glass, like a lens and soft, and none at all: solid panes. */
export const GLASSES = ["clear", "blur", "none"] as const;
export type Glass = (typeof GLASSES)[number];

/** The wave of the usual design stays one of the pictures. */
export const PICTURES = ["wave", ...SCENE_IDS] as const;
export type Picture = "wave" | SceneId;

export const GLOWS = { moon: null, blue: "#1d7dff", blood: "#ff1f3d", toxic: "#7dff2a", gold: "#ffb02e", violet: "#9a4dff" } as const;
/** Moonlight has no colour of its own; its controls are a cool white. */
export const MOON = "#c9cdd8";
export type Glow = keyof typeof GLOWS;
export const GLOW_IDS = Object.keys(GLOWS) as Glow[];

export type Tier = "plus" | "pro";
const RANK: Record<Tier, number> = { plus: 1, pro: 2 };

const NEEDS: Partial<Record<Picture | Glow, Tier>> = {
  hands: "plus",
  chrome: "plus",
  wings: "plus",
  statue: "pro",
  petals: "pro",
  helmet: "pro",
  blood: "pro",
  toxic: "pro",
  gold: "pro",
  violet: "pro",
};

export const tierFor = (id: Picture | Glow): Tier | null => NEEDS[id] ?? null;
export const allows = (tier: Tier | null, wanted: Tier | null): boolean => wanted === null || (tier !== null && RANK[tier] >= RANK[wanted]);

export function useTier(): Tier | null {
  const plan = useSync()?.account?.plan;
  return plan === "plus" || plan === "pro" ? plan : null;
}

/** The dots that fly from under a press and the petals after a like. */
export const SPARKS = ["off", "few", "usual"] as const;
export type Sparks = (typeof SPARKS)[number];

interface BetaLook {
  glass: Glass;
  picture: Picture;
  glow: Glow;
  /** Coloured light on the edges of the panes. */
  rim: boolean;
  sparks: Sparks;
}

const KEY = "wave.beta";
const DEFAULTS: BetaLook = { glass: "none", picture: "columns", glow: "blue", rim: true, sparks: "usual" };

function kept(): BetaLook {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<BetaLook>;
    return {
      glass: GLASSES.includes(raw.glass as Glass) ? (raw.glass as Glass) : DEFAULTS.glass,
      picture: PICTURES.includes(raw.picture as Picture) ? (raw.picture as Picture) : DEFAULTS.picture,
      glow: GLOW_IDS.includes(raw.glow as Glow) ? (raw.glow as Glow) : DEFAULTS.glow,
      rim: raw.rim !== false,
      sparks: SPARKS.includes(raw.sparks as Sparks) ? (raw.sparks as Sparks) : DEFAULTS.sparks,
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

/** What may be shown now: a picture or colour of a plan that ran out steps back to a free one. */
export function useBetaShown(): BetaLook {
  const look = useBetaLook();
  const tier = useTier();
  return {
    ...look,
    picture: allows(tier, tierFor(look.picture)) ? look.picture : DEFAULTS.picture,
    glow: allows(tier, tierFor(look.glow)) ? look.glow : DEFAULTS.glow,
  };
}
