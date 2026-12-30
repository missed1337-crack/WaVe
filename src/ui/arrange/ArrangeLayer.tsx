import { haptic } from "../ports/haptics";
import { useEffect, type JSX } from "react";
import { createPortal, flushSync } from "react-dom";
import { Button } from "../components/Button";
import { pushLayer } from "../components/layers";
import { reducedEffectsNow } from "../effects";
import { phone } from "../ports/platform";
import { useTranslation } from "../ports/i18n";
import { useCustomizationStore } from "../ports/settings";
import { afterMove, arrangementChanged, keepArrangement, NOTHING_MOVED, setOrder, stopArranging, toggleHidden, useArrange, type Mode, type Place } from "./arrange";
import "./arrange.css";

const HOLD_MS = 460;
/** On the phone's bar a held finger first moves the light over the tabs; only a long one takes the tabs themselves. */
const HOLD_BAR_MS = 1300;
const SLOP_PX = 7;
/** A press of the mouse slips more easily than it seems: only a clear pull takes the item along. */
const PULL_PX = 18;
/** The little sign on the corner of an item is pressed in a circle around it. */
const BADGE_PX = 15;
const EDGE_PX = 90;
const GLIDE = { duration: 320, easing: "cubic-bezier(.2,1.25,.35,1)" };
/** In these groups an item goes with the mouse at once; elsewhere the button would slip away from a careless press. */
const LOOSE: readonly string[] = ["menu", "pins"];

interface Point {
  x: number;
  y: number;
}
interface Held {
  node: HTMLElement;
  box: HTMLElement;
  place: Place;
  /** From the pointer to the middle of the item. */
  grip: Point;
  at: Point;
  /** Where the middles of all items of the group stand, in the order of the page. */
  slots: Point[];
}
interface Panel {
  node: HTMLElement;
  from: Point;
}

const itemsOf = (box: HTMLElement): HTMLElement[] => [...box.querySelectorAll<HTMLElement>("[data-item]")].filter((node) => node.closest("[data-arrange]") === box);
const idsOf = (box: HTMLElement): string[] => itemsOf(box).map((node) => node.dataset.item!);
const middle = (node: HTMLElement): Point => {
  const { left, top, width, height } = node.getBoundingClientRect();
  return { x: left + width / 2, y: top + height / 2 };
};
const zoomOf = (node: HTMLElement): number => (node as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom ?? 1;

/** The slot nearest to a point. */
export function nearest(slots: readonly Point[], at: Point): number {
  let best = 0;
  const far = (slot: Point) => Math.hypot(slot.x - at.x, slot.y - at.y);
  slots.forEach((slot, index) => {
    if (far(slot) < far(slots[best])) best = index;
  });
  return best;
}

/** Listens to the whole page: a held item leaves its place, the others make room, a loose panel finds its edge. */
function watch(): () => void {
  let pressed: { node: HTMLElement; id: number; x: number; y: number; mouse: boolean; timer: number } | null = null;
  let held: Held | null = null;
  let panel: Panel | null = null;
  let swallow = false;
  let frame = 0;
  const glides = new WeakMap<HTMLElement, Animation>();
  const mode = (): Mode => useArrange.getState().mode;

  const follow = () => {
    if (!held) return;
    const { node, at, grip, slots, box } = held;
    const home = slots[itemsOf(box).indexOf(node)];
    if (!home) return;
    const zoom = zoomOf(node);
    node.style.translate = `${(at.x + grip.x - home.x) / zoom}px ${(at.y + grip.y - home.y) / zoom}px`;
  };

  const measure = (box: HTMLElement, node: HTMLElement): Point[] => {
    const carried = node.style.translate;
    node.style.translate = "none";
    const slots = itemsOf(box).map((item) => {
      glides.get(item)?.cancel();
      return middle(item);
    });
    node.style.translate = carried;
    return slots;
  };

  const settle = () => {
    if (!held) return;
    const { box, node, place, at, grip, slots } = held;
    const items = itemsOf(box);
    const from = items.indexOf(node);
    const to = nearest(slots, { x: at.x + grip.x, y: at.y + grip.y });
    if (from < 0 || from === to) return;
    const before = new Map(items.map((item) => [item, middle(item)]));
    flushSync(() => setOrder(place, afterMove(useArrange.getState().kept.order[place], idsOf(box), from, to)));
    held.slots = measure(box, node);
    itemsOf(box).forEach((item, index) => {
      const was = before.get(item);
      if (item === node || !was || reducedEffectsNow()) return;
      const zoom = zoomOf(item);
      const [dx, dy] = [(was.x - held!.slots[index].x) / zoom, (was.y - held!.slots[index].y) / zoom];
      if (Math.abs(dx) + Math.abs(dy) > 1) glides.set(item, item.animate([{ translate: `${dx}px ${dy}px` }, { translate: "0 0" }], GLIDE));
    });
  };

  /** A long page moves under an item carried to its edge. */
  const creep = () => {
    frame = 0;
    if (!held) return;
    const scroller = held.box.closest<HTMLElement>('[data-zone="page"]');
    if (!scroller) return;
    const edge = scroller.getBoundingClientRect();
    const by = held.at.y < edge.top + EDGE_PX ? -12 : held.at.y > edge.bottom - EDGE_PX ? 12 : 0;
    if (by !== 0) {
      const was = scroller.scrollTop;
      scroller.scrollTop += by;
      const moved = scroller.scrollTop - was;
      held.slots = held.slots.map(({ x, y }) => ({ x, y: y - moved }));
      settle();
      follow();
    }
    frame = requestAnimationFrame(creep);
  };

  const lift = (node: HTMLElement, x: number, y: number, how: Mode) => {
    const box = node.closest<HTMLElement>("[data-arrange]");
    if (!box) return;
    if (mode() !== how) flushSync(() => useArrange.setState({ mode: how }));
    if (!node.isConnected) return;
    const slots = measure(box, node);
    const home = slots[itemsOf(box).indexOf(node)];
    // in full mode a tall shelf has just become a low one and may have left the pointer: then it is held by its middle
    const near = Math.abs(home.x - x) <= node.getBoundingClientRect().width && Math.abs(home.y - y) <= node.getBoundingClientRect().height;
    held = { node, box, place: box.dataset.arrange as Place, grip: near ? { x: home.x - x, y: home.y - y } : { x: 0, y: 0 }, at: { x, y }, slots };
    node.setAttribute("data-held", "");
    haptic("press");
    follow();
    frame ||= requestAnimationFrame(creep);
  };

  const drop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    if (held) {
      const { node } = held;
      const from = node.style.translate;
      node.style.translate = "";
      node.removeAttribute("data-held");
      if (!reducedEffectsNow() && from) glides.set(node, node.animate([{ translate: from, scale: "1.1" }, { translate: "0 0", scale: "1" }], GLIDE));
      held = null;
      swallow = true;
      if (mode() === "quick") useArrange.setState({ mode: "off" });
    }
    if (panel) {
      const { node, from } = panel;
      const { x, y } = from;
      node.style.translate = "";
      node.removeAttribute("data-held");
      panel = null;
      swallow = true;
      document.documentElement.removeAttribute("data-panel-over");
      const over = edgeAt(last, { x, y });
      if (over) useCustomizationStore.getState().setNavigation(over);
    }
  };

  let last: Point = { x: 0, y: 0 };
  /** The edge a panel would stick to; none while it has hardly been moved. */
  const edgeAt = (at: Point, from: Point): "top" | "side" | null => {
    if (Math.hypot(at.x - from.x, at.y - from.y) < 60) return null;
    const side = at.x / window.innerWidth;
    const top = at.y / window.innerHeight;
    return side < 0.16 && side < top ? "side" : top < 0.2 ? "top" : null;
  };

  const forget = () => {
    if (pressed) window.clearTimeout(pressed.timer);
    pressed = null;
  };

  const badge = (x: number, y: number): boolean => {
    for (const node of document.querySelectorAll<HTMLElement>("[data-arrange] [data-item]:not([data-stays])")) {
      const { left, top } = node.getBoundingClientRect();
      if (Math.hypot(left + 5 - x, top + 5 - y) > BADGE_PX) continue;
      const box = node.closest<HTMLElement>("[data-arrange]")!;
      toggleHidden(box.dataset.arrange as Place, node.dataset.item!, idsOf(box));
      return true;
    }
    return false;
  };

  const down = (event: PointerEvent) => {
    if (event.button !== 0 || !event.isPrimary || !(event.target instanceof Element)) return;
    swallow = false;
    last = { x: event.clientX, y: event.clientY };
    const node = event.target.closest<HTMLElement>("[data-arrange] [data-item]");
    if (mode() === "full") {
      if (event.target.closest("[data-arrange-bar]")) return;
      event.preventDefault();
      event.stopPropagation();
      swallow = true;
      if (badge(event.clientX, event.clientY)) return;
      if (node) return lift(node, event.clientX, event.clientY, "full");
      const loose = event.target.closest<HTMLElement>("[data-arrange-panel]");
      if (loose) {
        panel = { node: loose, from: { x: event.clientX, y: event.clientY } };
        loose.setAttribute("data-held", "");
        return;
      }
      // the page is still scrolled by a finger; a press next to everything ends the arranging, as on a phone's home screen
      if (!event.target.closest('[data-arrange="home"], [data-zone="player"]')) stopArranging();
      return;
    }
    if (!node || event.target instanceof HTMLInputElement) return;
    const place = node.closest<HTMLElement>("[data-arrange]")!.dataset.arrange!;
    // on the page a long press opens the menu of a song
    if (place === "home") return;
    const { clientX: x, clientY: y, pointerId: id } = event;
    const mouse = event.pointerType === "mouse";
    pressed = {
      node,
      id,
      x,
      y,
      mouse: mouse && LOOSE.includes(place),
      timer: window.setTimeout(() => {
        pressed = null;
        // whatever else followed this finger lets go of it
        node.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, pointerId: id }));
        lift(node, x, y, "full");
      }, phone && place === "menu" ? HOLD_BAR_MS : HOLD_MS),
    };
  };

  const move = (event: PointerEvent) => {
    last = { x: event.clientX, y: event.clientY };
    if (pressed && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > (pressed.mouse ? PULL_PX : SLOP_PX)) {
      const { node, x, y, mouse } = pressed;
      forget();
      if (mouse) lift(node, x, y, "quick");
    }
    if (held) {
      event.stopPropagation();
      held.at = last;
      settle();
      follow();
    } else if (panel) {
      event.stopPropagation();
      const zoom = zoomOf(panel.node);
      panel.node.style.translate = `${(last.x - panel.from.x) / zoom}px ${(last.y - panel.from.y) / zoom}px`;
      const over = edgeAt(last, panel.from);
      if (over) document.documentElement.setAttribute("data-panel-over", over);
      else document.documentElement.removeAttribute("data-panel-over");
    }
  };

  const up = (event: PointerEvent) => {
    forget();
    if (!held && !panel) return;
    event.stopPropagation();
    drop();
  };
  const cancelled = (event: PointerEvent) => {
    if (event.isTrusted) up(event);
  };
  const click = (event: MouseEvent) => {
    if (event.target instanceof Element && event.target.closest("[data-arrange-bar]")) return;
    if (!swallow && mode() !== "full") return;
    swallow = false;
    event.preventDefault();
    event.stopPropagation();
  };
  // the page must not go after the finger that carries an item, and a held link has no menu of its own
  const touch = (event: TouchEvent) => {
    if ((held || panel) && event.cancelable) event.preventDefault();
  };
  const menu = (event: Event) => {
    if (held || panel || mode() === "full") {
      event.preventDefault();
      event.stopPropagation();
    }
  };
  const native = (event: DragEvent) => {
    if (event.target instanceof Element && event.target.closest("a, img")) event.preventDefault();
  };

  const capture = { capture: true } as const;
  document.addEventListener("pointerdown", down, capture);
  document.addEventListener("pointermove", move, capture);
  document.addEventListener("pointerup", up, capture);
  document.addEventListener("pointercancel", cancelled, capture);
  document.addEventListener("click", click, capture);
  document.addEventListener("contextmenu", menu, capture);
  document.addEventListener("dragstart", native, capture);
  document.addEventListener("touchmove", touch, { capture: true, passive: false });
  return () => {
    forget();
    drop();
    document.removeEventListener("pointerdown", down, capture);
    document.removeEventListener("pointermove", move, capture);
    document.removeEventListener("pointerup", up, capture);
    document.removeEventListener("pointercancel", cancelled, capture);
    document.removeEventListener("click", click, capture);
    document.removeEventListener("contextmenu", menu, capture);
    document.removeEventListener("dragstart", native, capture);
    document.removeEventListener("touchmove", touch, capture);
  };
}

export function ArrangeLayer({ panels }: { panels: boolean }): JSX.Element | null {
  const mode = useArrange((state) => state.mode);
  useEffect(watch, []);
  useEffect(() => {
    const root = document.documentElement;
    if (mode === "off") return;
    root.dataset.arranging = mode;
    return () => {
      delete root.dataset.arranging;
    };
  }, [mode]);
  return mode === "full" ? <Bar panels={panels} /> : null;
}

function Bar({ panels }: { panels: boolean }): JSX.Element {
  const { t } = useTranslation();
  const changed = useArrange((state) => arrangementChanged(state.kept));
  useEffect(() => pushLayer(stopArranging), []);
  return createPortal(
    <>
      {panels ? (
        <>
          <i className="arrange-edge" data-edge="side" aria-hidden="true" />
          <i className="arrange-edge" data-edge="top" aria-hidden="true" />
        </>
      ) : null}
      <div className="arrange-bar" data-arrange-bar="" role="status">
        <span>{t(panels ? "ui.arrange.line" : "ui.arrange.line_phone")}</span>
        <Button variant="text" size="s" disabled={!changed} onClick={() => keepArrangement(NOTHING_MOVED)}>
          {t("ui.arrange.back")}
        </Button>
        <Button variant="primary" size="s" onClick={stopArranging}>
          {t("ui.sizes.done")}
        </Button>
      </div>
    </>,
    document.body,
  );
}

