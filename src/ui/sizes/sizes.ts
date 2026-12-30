import { create } from "zustand";
import { QUEUE_PANEL, RAIL } from "../geometry";
import { PURE_NARROW, PURE_WIDE } from "../pure/sideWidth";
import { phone } from "../ports/platform";

/** Parts of the app that the user shapes. A part carries data-zone with its name; "arts" are the covers everywhere. */
export const ZONES = ["menu", "player", "arts", "title", "covers", "mixes", "shelves", "page", "queue", "settings", "popups", "windows"] as const;
export type Zone = (typeof ZONES)[number];
export const KNOBS = ["size", "width", "height", "icons", "text", "cover", "list", "round", "cover_round"] as const;
export type Knob = (typeof KNOBS)[number];
/** Corners are kept as they are, in pixels or in per cent of a cover; there is no usual value common to every look. */
export const isRound = (knob: Knob): boolean => knob === "round" || knob === "cover_round";
export const roundUnit = (zone: Zone, knob: Knob): "px" | "%" => (zone === "arts" || knob === "cover_round" ? "%" : "px");
/** Per cent of the usual size, or the corners; what is not there is as usual. */
export type Sizes = Partial<Record<Zone, Partial<Record<Knob, number>>>>;

/** The colour of a pane and how much of it covers the page, in per cent. */
export interface Tone {
  color: string;
  depth: number;
}
export type Tones = Partial<Record<Zone, Tone>>;
/** Parts that are panes of their own and take a colour. */
/** The usual window of the settings: Settings.module.css. */
const SETTINGS = { width: 1080, height: 780, list: 288 };
export const PANES: readonly Zone[] = ["menu", "player", "queue", "settings", "popups", "windows"];
export const DEPTH = 72;

/** How the frame of the app stands now: the same part is built differently in each. */
export interface Frame {
  phone: boolean;
  beta: boolean;
  /** The system design, and whether its sidebar shows the names. */
  pure?: boolean;
  wide?: boolean;
  side: boolean;
  railOpen: boolean;
}

const WHOLE: readonly [number, number] = [60, 160];
const CORNERS: readonly [number, number] = [0, 48];
const HALF: readonly [number, number] = [0, 50];
const RANGES: Partial<Record<Zone, Partial<Record<Knob, readonly [number, number]>>>> = {
  menu: { size: [70, 150], width: [80, 220], round: CORNERS },
  player: { size: [70, 140], width: [70, 100], height: [80, 180], cover: [60, 130], round: CORNERS, cover_round: HALF },
  arts: { round: HALF },
  mixes: { round: [0, 90] },
  title: { size: [30, 120] },
  page: { size: [70, 150] },
  settings: { size: [70, 140], width: [75, 150], height: [60, 140], list: [70, 160], round: CORNERS },
  popups: { size: [70, 140], round: CORNERS },
  windows: { size: [70, 140], round: CORNERS },
  queue: { width: [75, 170], round: CORNERS },
};
/** The narrowest player in which its buttons do not meet. */
const PLAYER_LEAST_PX = 820;
export const rangeOf = (zone: Zone, knob: Knob): readonly [number, number] => RANGES[zone]?.[knob] ?? WHOLE;

export function zonesOf(frame: Frame): Zone[] {
  return ZONES.filter((zone) => !(zone === "queue" && frame.phone) && !(zone === "covers" && !frame.beta));
}

export function knobsOf(zone: Zone, frame: Frame): Knob[] {
  if (zone === "arts") return ["round"];
  if (zone === "menu") {
    if (frame.phone) return ["size", "icons", "round"];
    if (frame.pure) return frame.wide ? ["size", "width", "icons", "text", "round"] : ["size", "width", "icons", "round"];
    if (!frame.beta) return frame.side ? (frame.railOpen ? ["size", "width", "icons", "text"] : ["size", "width", "icons"]) : ["size", "icons"];
    return frame.side ? ["size", "width", "icons", "round"] : ["size", "icons", "text", "round"];
  }
  if (zone === "player") return frame.phone ? ["size", "cover", "round", "cover_round"] : ["size", "width", "height", "cover", "round", "cover_round"];
  if (zone === "settings") return frame.phone ? ["size"] : ["size", "width", "height", "list", "round"];
  if (zone === "queue") return ["size", "width", "round"];
  return zone === "mixes" || zone === "popups" || zone === "windows" ? ["size", "round"] : ["size"];
}

const KEY = "wave.sizes";
const TONES_KEY = "wave.tones";

function readTones(): Tones {
  try {
    const raw = JSON.parse(localStorage.getItem(TONES_KEY) ?? "{}") as Record<string, Partial<Tone> | undefined>;
    const tones: Tones = {};
    for (const zone of PANES) {
      const { color, depth } = raw[zone] ?? {};
      // the colour goes into a style sheet, so nothing but a colour may come from the outside
      if (typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)) tones[zone] = { color, depth: typeof depth === "number" ? Math.min(100, Math.max(0, depth)) : DEPTH };
    }
    return tones;
  } catch {
    return {};
  }
}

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
  sizes[zone] = kept === 100 && !isRound(knob) ? others : { ...others, [knob]: kept };
  if (Object.keys(sizes[zone]).length === 0) delete sizes[zone];
}

export const useSizes = create<{ sizes: Sizes; tones: Tones; editing: boolean }>(() => ({ sizes: read(), tones: readTones(), editing: false }));

export function keepTones(tones: Tones): void {
  useSizes.setState({ tones });
  try {
    localStorage.setItem(TONES_KEY, JSON.stringify(tones));
  } catch {
    /* Session only */
  }
}

export function setTone(zone: Zone, tone: Tone | null): void {
  const { [zone]: _, ...others } = useSizes.getState().tones;
  keepTones(tone ? { ...others, [zone]: tone } : others);
}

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
  for (const zone of zones) if (zone !== "arts" && !INSIDE_PAGE.includes(zone)) put(sizes, zone, "size", value);
  keepSizes(sizes);
}
const INSIDE_PAGE: readonly Zone[] = ["title", "covers", "mixes", "shelves"];

export function resetZone(zone: Zone): void {
  const { [zone]: _, ...sizes } = useSizes.getState().sizes;
  keepSizes(sizes);
  setTone(zone, null);
}

const part = (sizes: Sizes, zone: Zone, knob: Knob = "size"): number => (sizes[zone]?.[knob] ?? 100) / 100;

export const useZoneScale = (zone: Zone): number => useSizes((state) => part(state.sizes, zone));

/** What the menu on the left takes from the page. */
export function menuSpace(base: number, sizes: Sizes, frame: Frame): number {
  if (base === 0) return 0;
  return Math.round((base + menuWidth(frame) * (part(sizes, "menu", "width") - 1)) * part(sizes, "menu"));
}
const menuWidth = (frame: Frame): number => (frame.pure ? (frame.wide ? PURE_WIDE : PURE_NARROW) : frame.beta ? 68 : frame.railOpen ? RAIL.open : RAIL.width);

const n = (value: number): string => String(Math.round(value * 1000) / 1000);

/** Whether words on this colour have to be dark. */
export function isLight(color: string): boolean {
  const [red, green, blue] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255);
  return red * 0.299 + green * 0.587 + blue * 0.114 > 0.62;
}
const DARK_INK = "--n-ink:#0c0d10;--n-ink-2:#33363d;--n-ink-3:#5a5e68;--n-field:#fff;";
const LIGHT_INK = "--n-ink:#f5f6f9;--n-ink-2:#c6cad4;--n-ink-3:#9ca1ad;--n-field:#0a0b0d;";
/** A colour this thin does not decide what the words stand on. */
const INK_DEPTH = 45;

/** The pane of a part, where the part itself is only a place for it. */
const paneOf = (zone: Zone, frame: Frame): string => (zone === "menu" && frame.phone ? (frame.beta ? " [data-lens]" : ">:is(nav,a)") : "");

/** The rules for everything that is not as usual. Nothing changed gives an empty sheet. */
export function sizeSheet(sizes: Sizes, frame: Frame, space: number, tones: Tones = {}): string {
  if (Object.keys(sizes).length + Object.keys(tones).length === 0) return "";
  const rules: string[] = [];
  const rule = (zone: Zone, body: string, inner = "") => rules.push(`:root:root:root:root [data-zone="${zone}"]${inner}{${body}}`);
  const of = (zone: Zone, knob?: Knob) => part(sizes, zone, knob);
  const has = (zone: Zone, knob?: Knob) => of(zone, knob) !== 1;

  const menu = of("menu");
  const player = of("player");
  const page = of("page");
  /** The lower bar of the phone with the space under and over it, as phone.module.css has them. */
  const dock = frame.pure ? { high: 62, gap: 16, player: 56 } : { high: 74, gap: 12, player: 72 };
  const playerHeight = frame.phone ? dock.player : (frame.beta ? 72 : 64) * of("player", "height");
  /** By how much the player reaches further into the page than usual. */
  const more = frame.phone ? dock.high * (menu - 1) + dock.player * (player - 1) : (14 + playerHeight) * player - (frame.beta ? 86 : 78);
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
    if (has("player") || has("menu")) rule("player", `zoom:${n(player)};bottom:calc(${n((dock.high * menu + dock.gap) / player)}px + ${sys("bottom", player)})!important;`);
  } else {
    if (has("player")) rule("player", `zoom:${n(player)};${rail(player)}`);
    if (has("player", "width")) rule("player", `width:max(min(${PLAYER_LEAST_PX}px,100% - var(--rail-space,0px) - 28px),(100% - var(--rail-space,0px) - 28px)*${n(of("player", "width"))})!important;margin-inline:auto!important;`);
    if (has("player", "height")) rule("player", `height:${n(playerHeight)}px!important;${frame.beta || frame.pure ? `border-radius:${n(playerHeight / 2)}px!important;` : ""}`);
  }
  if (has("player", "cover")) rule("player", `zoom:${n(of("player", "cover"))};`, frame.phone ? ">button:first-child>:first-child" : ' [data-tour="lyrics"]>:first-child');

  // what is as wide as the page counts the space under the menu in its own pixels
  const under = (scale: number) => ((frame.beta || frame.pure) && frame.side && !frame.phone ? `--page-left:${n((space + 6) / scale)}px;` : "");
  for (const zone of INSIDE_PAGE) if (has(zone)) rule(zone, `zoom:${n(of(zone))};${zone === "title" ? "" : under(of(zone) * page)}`);

  const bar = frame.beta || frame.side || frame.phone ? 0 : 62 * (menu - 1);
  if (has("page") || more !== 0 || bar !== 0) {
    const top = frame.phone
      ? frame.pure
        ? "0px"
        : `calc(52px/${n(page)} + ${sys("top", page)})`
      : `${n((frame.pure ? 0 : frame.beta ? (frame.side ? 58 : 0) : 62 + bar) / page)}px`;
    rule("page", `zoom:${n(page)};top:${top}!important;${rail(page)}`);
    const end = frame.phone ? 174 : frame.beta || frame.pure ? 116 : 90;
    rule("page", `padding-bottom:calc(${n((end + more) / page)}px + ${sys("bottom", page)})!important;`, ">[data-page]");
  }
  // the bar of the phone keeps its size while the page under it grows
  if (frame.phone && frame.pure && has("page")) rule("page", `padding-top:calc(56px/${n(page)} + ${sys("top", page)})!important;`, ">[data-page]");
  // the menu on top lies over the page, which begins lower the larger the menu is
  if (frame.beta && !frame.side && !frame.phone && (has("menu") || has("page"))) rule("page", `padding-top:${n((18 + 70 * menu) / page)}px!important;`, ">[data-page]");

  if (!frame.phone) {
    const queue = of("queue");
    const top = frame.pure ? 64 : frame.beta ? (frame.side ? 64 : 12 + 70 * menu) : 60 + bar;
    if (has("queue") || more !== 0 || has("menu"))
      rule("queue", `zoom:${n(queue)};top:${n(top / queue)}px!important;bottom:${n(((frame.beta || frame.pure ? 98 : 88) + more) / queue)}px!important;`);
    if (has("queue", "width")) rule("queue", `width:min(${n(QUEUE_PANEL.width * of("queue", "width"))}px,calc(90vw/${n(queue)}))!important;`);
  }

  if (has("settings")) rule("settings", `zoom:${n(of("settings"))};`);
  if (has("settings", "width")) rule("settings", `max-width:${n(SETTINGS.width * of("settings", "width"))}px!important;`);
  if (has("settings", "height")) rule("settings", `height:${n(SETTINGS.height * of("settings", "height"))}px!important;`);
  if (has("settings", "list")) rule("settings", `width:${n(SETTINGS.list * of("settings", "list"))}px!important;`, ">aside");

  if (has("popups")) {
    const popups = of("popups");
    rule("popups", `zoom:${n(popups)};`);
    rule("popups", `max-height:calc((100dvh - 24px - var(--sys-top,0px) - var(--sys-bottom,0px))/${n(popups)})!important;max-width:calc((100vw - 24px)/${n(popups)})!important;`, '[role="menu"]');
  }
  if (has("windows")) {
    const windows = of("windows");
    rule("windows", `zoom:${n(windows)};max-height:calc((100dvh - 24px - var(--sys-top,0px))/${n(windows)})!important;`);
  }

  for (const zone of ZONES) {
    const round = sizes[zone]?.round;
    if (round === undefined || zone === "arts") continue;
    if (zone === "mixes") {
      rule(zone, `border-radius:${round}px!important;`, " [data-mix]");
      continue;
    }
    rule(zone, `border-radius:${round}px!important;`, paneOf(zone, frame));
    // what lies in a round pane is round about the same middle
    const inner = `border-radius:${Math.max(0, round - 8)}px!important;`;
    if (zone === "menu" && !frame.phone) rule(zone, inner, " :is([data-item]:is(a,button),[data-item]>:is(a,button),[data-item]>span[aria-hidden])");
    if (zone === "popups") rule(zone, inner, ' [role^="menuitem"]');
  }
  const coverRound = sizes.player?.cover_round;
  if (coverRound !== undefined) rule("player", `border-radius:${coverRound}%!important;`, frame.phone ? " [data-cover]" : ' [data-tour="lyrics"]>:first-child');
  const arts = sizes.arts?.round;
  if (arts !== undefined)
    rules.push(`:root:root:root [data-cover="square"],:root:root:root :is(button,a,span,div):has(>[data-cover="square"]:first-child):not([data-tour],[data-item],[role="listitem"]){border-radius:${arts}%!important}`);

  for (const zone of PANES) {
    const tone = tones[zone];
    if (!tone) continue;
    const ink = tone.depth >= INK_DEPTH ? `${isLight(tone.color) ? DARK_INK : LIGHT_INK}color:var(--n-ink);` : "";
    rule(zone, `background:var(--n-pane-sheen,none),color-mix(in srgb,${tone.color} ${Math.round(tone.depth)}%,transparent)!important;${ink}`, paneOf(zone, frame));
  }
  return rules.join("\n");
}
