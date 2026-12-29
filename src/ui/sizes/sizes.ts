import { create } from "zustand";
import { QUEUE_PANEL, RAIL } from "../geometry";
import { phone } from "../ports/platform";

/** Parts of the app whose size the user sets. A part carries data-zone with its name. */
export const ZONES = ["menu", "player", "title", "covers", "mixes", "shelves", "page", "queue", "settings", "popups", "windows"] as const;
export type Zone = (typeof ZONES)[number];
export const KNOBS = ["size", "width", "height", "icons", "text", "cover", "list"] as const;
export type Knob = (typeof KNOBS)[number];
/** Per cent of the usual size; what is not there is 100. */
export type Sizes = Partial<Record<Zone, Partial<Record<Knob, number>>>>;

/** How the frame of the app stands now: the same part is built differently in each. */
export interface Frame {
  phone: boolean;
  beta: boolean;
  side: boolean;
  railOpen: boolean;
}

const WHOLE: readonly [number, number] = [60, 160];
const RANGES: Partial<Record<Zone, Partial<Record<Knob, readonly [number, number]>>>> = {
  menu: { size: [70, 150], width: [80, 220] },
  player: { size: [70, 140], width: [70, 100], height: [80, 180], cover: [60, 130] },
  title: { size: [30, 120] },
  page: { size: [70, 150] },
  settings: { size: [70, 140], width: [75, 150], height: [60, 140], list: [70, 160] },
  popups: { size: [70, 140] },
  windows: { size: [70, 140] },
  queue: { width: [75, 170] },
};
/** The narrowest player in which its buttons do not meet. */
const PLAYER_LEAST_PX = 820;
export const rangeOf = (zone: Zone, knob: Knob): readonly [number, number] => RANGES[zone]?.[knob] ?? WHOLE;

export function zonesOf(frame: Frame): Zone[] {
  return ZONES.filter((zone) => !(zone === "queue" && frame.phone) && !(zone === "covers" && !frame.beta));
}

export function knobsOf(zone: Zone, frame: Frame): Knob[] {
  if (zone === "menu") {
    if (frame.phone) return ["size", "icons"];
    return frame.side ? (frame.beta || frame.railOpen ? ["size", "width", "icons", "text"] : ["size", "width", "icons"]) : frame.beta ? ["size", "icons", "text"] : ["size", "icons"];
  }
  if (zone === "player") return frame.phone ? ["size", "cover"] : ["size", "width", "height", "cover"];
  if (zone === "settings") return frame.phone ? ["size"] : ["size", "width", "height", "list"];
  if (zone === "queue") return ["size", "width"];
  return ["size"];
}

const KEY = "wave.sizes";

function read(): Sizes {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, Record<string, unknown> | undefined>;
    const sizes: Sizes = {};
    for (const zone of ZONES)
      for (const knob of KNOBS) {
        const value = raw[zone]?.[knob];
        if (typeof value === "number" && Number.isFinite(value)) put(sizes, zone, knob, value);
      }
    return sizes;
  } catch {
    return {};
  }
}

function put(sizes: Sizes, zone: Zone, knob: Knob, value: number): void {
  const [min, max] = rangeOf(zone, knob);
  const kept = Math.round(Math.min(max, Math.max(min, value)));
  const { [knob]: _, ...others } = sizes[zone] ?? {};
  sizes[zone] = kept === 100 ? others : { ...others, [knob]: kept };
  if (Object.keys(sizes[zone]).length === 0) delete sizes[zone];
}

export const useSizes = create<{ sizes: Sizes; editing: boolean }>(() => ({ sizes: read(), editing: false }));

export function keepSizes(sizes: Sizes): void {
  useSizes.setState({ sizes });
  try {
    localStorage.setItem(KEY, JSON.stringify(sizes));
  } catch {
    /* Session only */
  }
}

export function setSize(zone: Zone, knob: Knob, value: number): void {
  const sizes = { ...useSizes.getState().sizes };
  put(sizes, zone, knob, value);
  keepSizes(sizes);
}

/** One slider for everything: every part gets the same size, as far as its own limits let it. */
export function setAll(value: number, zones: readonly Zone[]): void {
  const sizes = { ...useSizes.getState().sizes };
  // what stands on the page grows with the page
  for (const zone of zones) if (!INSIDE_PAGE.includes(zone)) put(sizes, zone, "size", value);
  keepSizes(sizes);
}
const INSIDE_PAGE: readonly Zone[] = ["title", "covers", "mixes", "shelves"];

export function resetZone(zone: Zone): void {
  const { [zone]: _, ...sizes } = useSizes.getState().sizes;
  keepSizes(sizes);
}

const part = (sizes: Sizes, zone: Zone, knob: Knob = "size"): number => (sizes[zone]?.[knob] ?? 100) / 100;

export const useZoneScale = (zone: Zone): number => useSizes((state) => part(state.sizes, zone));

/** What the menu on the left takes from the page. */
export function menuSpace(base: number, sizes: Sizes, frame: Frame): number {
  if (base === 0) return 0;
  return Math.round((base + menuWidth(frame) * (part(sizes, "menu", "width") - 1)) * part(sizes, "menu"));
}
const menuWidth = (frame: Frame): number => (frame.beta ? 68 : frame.railOpen ? RAIL.open : RAIL.width);

const n = (value: number): string => String(Math.round(value * 1000) / 1000);

/** The rules for everything that is not of its usual size. Nothing changed gives an empty sheet. */
export function sizeSheet(sizes: Sizes, frame: Frame, space: number): string {
  if (Object.keys(sizes).length === 0) return "";
  const rules: string[] = [];
  const rule = (zone: Zone, body: string, inner = "") => rules.push(`:root:root:root [data-zone="${zone}"]${inner}{${body}}`);
  const of = (zone: Zone, knob?: Knob) => part(sizes, zone, knob);
  const has = (zone: Zone, knob?: Knob) => of(zone, knob) !== 1;

  const menu = of("menu");
  const player = of("player");
  const page = of("page");
  const playerHeight = frame.phone ? 72 : (frame.beta ? 72 : 64) * of("player", "height");
  /** By how much the player reaches further into the page than usual. */
  const more = frame.phone ? 74 * (menu - 1) + 72 * (player - 1) : (14 + playerHeight) * player - (frame.beta ? 86 : 78);
  const sys = (side: string, zone: number) => `var(--sys-${side},0px)/${n(zone)}`;
  /** The space of the menu inside a part that has a scale of its own. */
  const rail = (scale: number) => (frame.side && !frame.phone ? `--rail-space:${n(space / scale)}px!important;` : "");

  if (has("menu")) {
    rule("menu", `zoom:${n(menu)};${frame.phone ? `bottom:calc(8px + ${sys("bottom", menu)})!important;` : ""}`);
  }
  if (has("menu", "width")) rule("menu", `width:${n(menuWidth(frame) * of("menu", "width"))}px!important;`);
  if (has("menu", "icons")) rule("menu", `zoom:${n(of("menu", "icons"))};`, " :is(a,button) :is(svg,img)");
  if (has("menu", "text")) rule("menu", `zoom:${n(of("menu", "text"))};`, " nav :is(a,button)>span:not([aria-hidden])");

  if (frame.phone) {
    if (has("player") || has("menu")) rule("player", `zoom:${n(player)};bottom:calc(${n((74 * menu + 12) / player)}px + ${sys("bottom", player)})!important;`);
  } else {
    if (has("player")) rule("player", `zoom:${n(player)};${rail(player)}`);
    if (has("player", "width")) rule("player", `width:max(min(${PLAYER_LEAST_PX}px,100% - var(--rail-space,0px) - 28px),(100% - var(--rail-space,0px) - 28px)*${n(of("player", "width"))})!important;margin-inline:auto!important;`);
    if (has("player", "height")) rule("player", `height:${n(playerHeight)}px!important;${frame.beta ? `border-radius:${n(playerHeight / 2)}px!important;` : ""}`);
  }
  if (has("player", "cover")) rule("player", `zoom:${n(of("player", "cover"))};`, frame.phone ? ">button:first-child>:first-child" : ' [data-tour="lyrics"]>:first-child');

  for (const zone of INSIDE_PAGE) if (has(zone)) rule(zone, `zoom:${n(of(zone))};`);

  const bar = frame.beta || frame.side || frame.phone ? 0 : 62 * (menu - 1);
  if (has("page") || more !== 0 || bar !== 0) {
    const top = frame.phone
      ? `calc(52px/${n(page)} + ${sys("top", page)})`
      : `${n((frame.beta ? (frame.side ? 58 : 0) : 62 + bar) / page)}px`;
    rule("page", `zoom:${n(page)};top:${top}!important;${rail(page)}`);
    const end = frame.phone ? 174 : frame.beta ? 116 : 90;
    rule("page", `padding-bottom:calc(${n((end + more) / page)}px + ${sys("bottom", page)})!important;`, ">[data-page]");
  }
  // the menu on top lies over the page, which begins lower the larger the menu is
  if (frame.beta && !frame.side && !frame.phone && (has("menu") || has("page"))) rule("page", `padding-top:${n((18 + 70 * menu) / page)}px!important;`, ">[data-page]");

  if (!frame.phone) {
    const queue = of("queue");
    const top = frame.beta ? (frame.side ? 64 : 12 + 70 * menu) : 60 + bar;
    if (has("queue") || more !== 0 || has("menu"))
      rule("queue", `zoom:${n(queue)};top:${n(top / queue)}px!important;bottom:${n(((frame.beta ? 98 : 88) + more) / queue)}px!important;`);
    if (has("queue", "width")) rule("queue", `width:min(${n(QUEUE_PANEL.width * of("queue", "width"))}px,calc(90vw/${n(queue)}))!important;`);
  }

  if (has("settings")) rule("settings", `zoom:${n(of("settings"))};`);
  if (has("settings", "width")) rule("settings", `max-width:${n(920 * of("settings", "width"))}px!important;`);
  if (has("settings", "height")) rule("settings", `height:${n(700 * of("settings", "height"))}px!important;`);
  if (has("settings", "list")) rule("settings", `width:${n(236 * of("settings", "list"))}px!important;`, ">aside");

  if (has("popups")) {
    const popups = of("popups");
    rule("popups", `zoom:${n(popups)};`);
    rule("popups", `max-height:calc((100dvh - 24px - var(--sys-top,0px) - var(--sys-bottom,0px))/${n(popups)})!important;max-width:calc((100vw - 24px)/${n(popups)})!important;`, '[role="menu"]');
  }
  if (has("windows")) {
    const windows = of("windows");
    rule("windows", `zoom:${n(windows)};max-height:calc((100dvh - 24px - var(--sys-top,0px))/${n(windows)})!important;`);
  }
  return rules.join("\n");
}
