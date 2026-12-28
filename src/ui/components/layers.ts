import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from "react";
import { DURATION_MS } from "../motion";
import { isEscapeGuarded } from "../ports/escape";

const stack: { onEscape: () => void }[] = [];

function onKeyDown(event: KeyboardEvent): void {
  if (event.key !== "Escape" || isEscapeGuarded()) return;
  const top = stack[stack.length - 1];
  if (!top) return;
  event.preventDefault();
  top.onEscape();
}

/** The phone's back gesture closes one thing at a time, like Escape. */
export function closeTopLayer(): boolean {
  const top = stack[stack.length - 1];
  top?.onEscape();
  return top !== undefined;
}

export function hasOpenLayer(): boolean {
  return stack.length > 0;
}

export function pushLayer(onEscape: () => void): () => void {
  const layer = { onEscape };
  if (stack.length === 0) window.addEventListener("keydown", onKeyDown);
  stack.push(layer);
  return () => {
    const index = stack.indexOf(layer);
    if (index === -1) return;
    stack.splice(index, 1);
    if (stack.length === 0) window.removeEventListener("keydown", onKeyDown);
  };
}

export const LAYER_ATTRIBUTE = "data-layer";

export const EDGE_PX = 12;

const FOCUSABLE = 'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

export function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)];
}

export function trapTab(event: ReactKeyboardEvent, root: HTMLElement): void {
  if (event.key !== "Tab") return;
  const items = focusables(root);
  if (items.length === 0) {
    event.preventDefault();
    return;
  }
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (event.shiftKey && (active === first || !root.contains(active))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (active === last || !root.contains(active))) {
    event.preventDefault();
    first.focus();
  }
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

export function usePresence(open: boolean, exitMs: number = DURATION_MS.quick): "in" | "out" | null {
  const [phase, setPhase] = useState<"in" | "out" | null>(open ? "in" : null);
  if (open && phase !== "in") setPhase("in");
  if (!open && phase === "in") setPhase("out");

  useEffect(() => {
    if (phase !== "out") return;
    const timer = window.setTimeout(() => setPhase(null), exitMs);
    return () => window.clearTimeout(timer);
  }, [phase, exitMs]);

  return phase;
}

/** Layers in the order they opened, so a press in one below is told from a press in one opened from here. */
const opened = new WeakMap<Element, number>();
let openings = 0;
let dismissable = 0;

const layerOf = (node: Element | null | undefined): Element | null => node?.closest(`[${LAYER_ATTRIBUTE}]`) ?? null;

/** Pressing the bar or window a menu was opened from closes the menu; pressing what was opened from the menu does not. */
function isBelow(layer: Element, own: Element | null, from: HTMLElement | null | undefined, target: Element): boolean {
  // another button of the same bar swaps the panel itself
  if (target.closest('[aria-haspopup="dialog"]')) return false;
  if (layer.hasAttribute("data-island") || (from && layer.contains(from))) return true;
  const [theirs, ours] = [opened.get(layer), own ? opened.get(own) : undefined];
  return theirs !== undefined && ours !== undefined && theirs < ours;
}

export function useLayer(
  open: boolean,
  root: RefObject<HTMLElement | null>,
  options: { onEscape: () => void; returnTo?: HTMLElement | null; quiet?: boolean; onOutside?: () => void },
): void {
  const latest = useRef(options);
  useLayoutEffect(() => {
    latest.current = options;
  });

  // taken while rendering: a field inside the layer may autofocus at commit, before any effect runs
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpener(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  }

  useEffect(() => {
    if (!open) return;
    return pushLayer(() => latest.current.onEscape());
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const previous = opener;
    const node = root.current;
    if (node) ((latest.current.quiet ? null : focusables(node)[0]) ?? node).focus({ preventScroll: true });
    return () => {
      const active = document.activeElement;
      // a press elsewhere already moved focus where the user wanted it
      if (active && active !== document.body && !node?.contains(active)) return;
      (latest.current.returnTo ?? previous)?.focus({ preventScroll: true });
    };
  }, [open, root, opener]);

  useEffect(() => {
    if (!open) return;
    const own = layerOf(root.current);
    if (own) opened.set(own, (openings += 1));
    if (!latest.current.onOutside) return;
    // Windows takes presses on the draggable title bar for itself, and the menu would never hear of them
    dismissable += 1;
    document.documentElement.toggleAttribute("data-dismissable", true);
    const onPointerDown = (event: Event) => {
      const outside = latest.current.onOutside;
      const target = event.target;
      if (!outside || !(target instanceof Node)) return;
      if (root.current?.contains(target) || latest.current.returnTo?.contains(target)) return;
      const layer = target instanceof Element ? layerOf(target) : null;
      if (layer && target instanceof Element && !isBelow(layer, own, latest.current.returnTo ?? opener, target)) return;
      outside();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      dismissable -= 1;
      if (dismissable === 0) document.documentElement.removeAttribute("data-dismissable");
    };
  }, [open, root, opener]);
}
