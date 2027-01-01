import { create } from "zustand";

/** Where the cover goes in the phone's full player: a card, the whole background, or a spinning record. */
export const PLAYER_LAYOUTS = ["card", "backdrop", "vinyl"] as const;
export type PlayerLayout = (typeof PLAYER_LAYOUTS)[number];
export const PLAY_COLOURS = ["white", "cover", "accent"] as const;
export type PlayColour = (typeof PLAY_COLOURS)[number];

export const MAX_COVER_BLUR = 40;
export const MAX_COVER_DIM = 70;
export const MAX_COVER_CORNER = 48;

export interface PlayerLook {
  layout: PlayerLayout;
  /** For the cover behind the player, px and per cent. */
  blur: number;
  dim: number;
  /** Of the card, px. */
  corner: number;
  play: PlayColour;
  centred: boolean;
  labels: boolean;
}

export const PLAYER_LOOK_DEFAULTS: PlayerLook = { layout: "card", blur: 0, dim: 15, corner: 24, play: "white", centred: false, labels: false };

const KEY = "nuvo.player.look";

const within = (value: unknown, max: number, otherwise: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : otherwise;
const oneOf = <T extends string>(value: unknown, all: readonly T[], otherwise: T): T => (all.includes(value as T) ? (value as T) : otherwise);

export function readPlayerLook(raw: string | null): PlayerLook {
  const plain = PLAYER_LOOK_DEFAULTS;
  try {
    const stored = (JSON.parse(raw ?? "{}") ?? {}) as Partial<Record<keyof PlayerLook, unknown>>;
    return {
      layout: oneOf(stored.layout, PLAYER_LAYOUTS, plain.layout),
      blur: within(stored.blur, MAX_COVER_BLUR, plain.blur),
      dim: within(stored.dim, MAX_COVER_DIM, plain.dim),
      corner: within(stored.corner, MAX_COVER_CORNER, plain.corner),
      play: oneOf(stored.play, PLAY_COLOURS, plain.play),
      centred: stored.centred === true,
      labels: stored.labels === true,
    };
  } catch {
    return { ...plain };
  }
}

function stored(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export const usePlayerLook = create<PlayerLook & { change(next: Partial<PlayerLook>): void }>((set, get) => ({
  ...readPlayerLook(stored()),
  change: (next) => {
    set(next);
    const { change: _change, ...look } = get();
    try {
      localStorage.setItem(KEY, JSON.stringify(look));
    } catch {
      // storage blocked: the look lasts this session
    }
  },
}));
