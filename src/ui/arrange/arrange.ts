import { create } from "zustand";

/** Groups whose items the user puts in an order of their own. A group carries data-arrange, an item data-item. */
export const PLACES = ["menu", "pins", "tail", "player", "transport", "rate", "home", "library"] as const;
export type Place = (typeof PLACES)[number];

/** Without these there would be no way back, so they can be moved but never put away. */
const STAYS: Partial<Record<Place, readonly string[]>> = {
  menu: ["home", "search", "library", "profile"],
  tail: ["account", "settings"],
  player: ["more"],
  transport: ["play"],
  library: ["all"],
};
export const stays = (place: Place, id: string): boolean => STAYS[place]?.includes(id) ?? false;

type Lists = Partial<Record<Place, string[]>>;
export interface Arrangement {
  order: Lists;
  hidden: Lists;
}

const KEY = "wave.arrange";
export const NOTHING_MOVED: Arrangement = { order: {}, hidden: {} };

function lists(raw: unknown): Lists {
  const from = (raw ?? {}) as Record<string, unknown>;
  const kept: Lists = {};
  for (const place of PLACES) {
    const ids = from[place];
    if (Array.isArray(ids) && ids.length > 0 && ids.every((id) => typeof id === "string")) kept[place] = [...new Set(ids as string[])];
  }
  return kept;
}

function read(): Arrangement {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Arrangement>;
    return { order: lists(raw.order), hidden: lists(raw.hidden) };
  } catch {
    return NOTHING_MOVED;
  }
}

/** "quick": one item is being carried by the mouse. "full": everything trembles until the user says it is done. */
export type Mode = "off" | "quick" | "full";

export const useArrange = create<{ kept: Arrangement; mode: Mode }>(() => ({ kept: read(), mode: "off" }));

export function keepArrangement(kept: Arrangement): void {
  useArrange.setState({ kept });
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    /* Session only */
  }
}

export const arrangementChanged = ({ order, hidden }: Arrangement): boolean => Object.keys(order).length > 0 || Object.keys(hidden).length > 0;

/** What the user put in order keeps it; an item they have never seen stays behind the one it usually follows. */
export function inOrder<T>(items: readonly T[], idOf: (item: T) => string, order: readonly string[] | undefined): T[] {
  if (!order?.length) return [...items];
  const places = new Map(order.map((id, at) => [id, at]));
  let last = -1;
  const ranked = items.map((item) => {
    last = places.get(idOf(item)) ?? last + 1 / (items.length + 1);
    return { item, rank: last };
  });
  return ranked.sort((a, b) => a.rank - b.rank).map(({ item }) => item);
}

/** The whole order after a move among the items on the screen; what is out of sight keeps its place. */
export function afterMove(order: readonly string[] | undefined, seen: readonly string[], from: number, to: number): string[] {
  const moved = [...seen];
  moved.splice(to, 0, ...moved.splice(from, 1));
  const all = order ? [...order, ...seen.filter((id) => !order.includes(id))] : seen;
  let next = 0;
  return all.map((id) => (seen.includes(id) ? moved[next++] : id));
}

export function setOrder(place: Place, order: string[]): void {
  const { kept } = useArrange.getState();
  keepArrangement({ ...kept, order: { ...kept.order, [place]: order } });
}

export function toggleHidden(place: Place, id: string, seen: readonly string[]): void {
  if (stays(place, id)) return;
  const { kept } = useArrange.getState();
  const before = kept.hidden[place] ?? [];
  const now = before.includes(id) ? before.filter((other) => other !== id) : [...before, id];
  const hidden = { ...kept.hidden, [place]: now };
  if (now.length === 0) delete hidden[place];
  // the order is written down with it, so that the item comes back to the same place
  keepArrangement({ order: { ...kept.order, [place]: kept.order[place] ?? [...seen] }, hidden });
}

export interface ItemMarks {
  "data-item": string;
  "data-put-away"?: "";
  "data-stays"?: "";
}

interface Arranged<T> {
  items: T[];
  marks(id: string): ItemMarks;
}

/** The items of a group as the user arranged them, and what each of them has to carry. */
export const useArranged = <T>(place: Place, items: readonly T[], idOf: (item: T) => string): Arranged<T> => useArranger(place)(items, idOf);

/** The same for a list that is only known after a component may have returned. */
export function useArranger(place: Place): <T>(items: readonly T[], idOf: (item: T) => string) => Arranged<T> {
  const order = useArrange((state) => state.kept.order[place]);
  const hidden = useArrange((state) => state.kept.hidden[place]);
  const all = useArrange((state) => state.mode === "full");
  const away = (id: string) => (hidden?.includes(id) ?? false) && !stays(place, id);
  return (items, idOf) => ({
    items: inOrder(items, idOf, order).filter((item) => all || !away(idOf(item))),
    marks: (id) => ({ "data-item": id, ...(away(id) ? { "data-put-away": "" as const } : {}), ...(stays(place, id) ? { "data-stays": "" as const } : {}) }),
  });
}

export const startArranging = (): void => useArrange.setState({ mode: "full" });
export const stopArranging = (): void => useArrange.setState({ mode: "off" });
