import { POCKET_MAX, POCKET_MIN, POCKET_RATIO, POCKET_SIZES, type PocketTop } from "../../src/pocket/contracts";
import type { Rect } from "../app/windowRules";
import type { NotchSession } from "../notch/session";

const EDGE_GAP = 24;
const MIN_VISIBLE = 80;

export interface PocketPlace {
  /** The width of the card. */
  size: number;
  /** Absent in places saved while the card was a square: they fit another window. */
  wide: true;
  x?: number;
  y?: number;
}

export const clampSize = (size: number) => Math.min(POCKET_MAX, Math.max(POCKET_MIN, Math.round(size)));

export const heightOf = (size: number) => Math.round(size / POCKET_RATIO);

// Linux gives a frameless window no shadow, and Windows draws a dark line around its own: the page draws the card in this margin.
export const pocketMargin = (session: NotchSession) => (session === "macos" ? 0 : 10);

export function pocketTop(session: NotchSession, heldByShell = false): PocketTop {
  if (session === "gnome-wayland") return heldByShell ? "app" : "window-menu";
  return session === "other-wayland" ? "none" : "app";
}

// A Wayland client never learns or sets its own position
export const remembersPlace = (session: NotchSession) => session === "x11" || session === "windows" || session === "macos";

export function validPlace(raw: unknown): PocketPlace | null {
  const place = raw as PocketPlace | null;
  if (!place || typeof place !== "object" || !Number.isFinite(place.size) || place.wide !== true) return null;
  const size = clampSize(place.size);
  return Number.isFinite(place.x) && Number.isFinite(place.y) ? { size, wide: true, x: Math.round(place.x!), y: Math.round(place.y!) } : { size, wide: true };
}

export function pocketBounds(place: PocketPlace | null, workAreas: Rect[], primary: Rect, margin: number): Rect {
  const size = place?.size ?? POCKET_SIZES.medium;
  const tall = heightOf(size);
  const box = { width: size + margin * 2, height: tall + margin * 2 };
  if (place?.x !== undefined && place.y !== undefined) {
    const { x, y } = place;
    const seen = workAreas.some(
      (area) =>
        Math.min(x + size, area.x + area.width) - Math.max(x, area.x) >= MIN_VISIBLE &&
        Math.min(y + tall, area.y + area.height) - Math.max(y, area.y) >= MIN_VISIBLE,
    );
    if (seen) return { x: x - margin, y: y - margin, ...box };
  }
  return {
    x: Math.round(primary.x + primary.width - size - EDGE_GAP) - margin,
    y: Math.round(primary.y + primary.height - tall - EDGE_GAP) - margin,
    ...box,
  };
}

export function kwinAboveScript(title: string, above: boolean): string {
  return `function pin(window) {
  if (window.caption !== ${JSON.stringify(title)}) return;
  window.keepAbove = ${above};
  window.onAllDesktops = ${above};
  window.skipTaskbar = true;
  window.skipPager = true;
  window.noBorder = true;
}
workspace.windowList().forEach(pin);
workspace.windowAdded.connect(pin);
`;
}
