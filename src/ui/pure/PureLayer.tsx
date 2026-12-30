import { useEffect, useLayoutEffect, useRef, type JSX, type RefObject } from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { bends, Lens } from "../beta/BetaFx";
import { hasOpenLayer } from "../components/layers";
import { reducedEffectsNow, useReducedEffects } from "../effects";
import { goBack } from "../phone/back";
import { haptic } from "../ports/haptics";
import { phone } from "../ports/platform";
import { isEntityRoute } from "../shell/navigate";
import { spring } from "./spring";

const SWITCHES = '[role="switch"], [role="radio"], [role="tab"], [aria-pressed], [role="menuitemradio"], [role="menuitemcheckbox"], a[data-nav], input[type="checkbox"]';
const DONE = "[data-like], [data-liked]";

/** Whatever changes its state under the finger answers it. */
function useTouchFeel(): void {
  useEffect(() => {
    if (!phone) return;
    const onClick = (event: MouseEvent) => {
      const node = event.target instanceof Element ? event.target : null;
      if (node?.closest(DONE)) haptic("done");
      else if (node?.closest(SWITCHES)) haptic("press");
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
}

const pageOf = (scroller: RefObject<HTMLElement | null>) => scroller.current?.querySelector<HTMLElement>("[data-page]") ?? null;

/** Going back brings the page from the side it went to. The way forward is in navigate.ts. */
function useWayBack(scroller: RefObject<HTMLElement | null>): void {
  const type = useNavigationType();
  const { key } = useLocation();
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (type !== "POP" || reducedEffectsNow()) return;
    const from = phone ? "translateX(-26%)" : "translateX(-24px)";
    pageOf(scroller)?.animate([{ opacity: 0, transform: from }, { opacity: 1, transform: "none" }], { duration: phone ? 460 : 380, easing: spring() });
  }, [key, type, scroller]);
}

const CLAIM_PX = 12;
const FLING = 0.45;
const OWN_DRAG = 'input, textarea, select, canvas, [role="slider"], [data-own-drag]';

function scrollsSideways(node: Element | null, end: Element): boolean {
  for (let at = node; at && at !== end; at = at.parentElement)
    if (at.scrollWidth > at.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(at).overflowX)) return true;
  return false;
}

/** A page inside a tab is pushed aside by the finger, and the one before it comes back. */
function useSwipeBack(scroller: RefObject<HTMLElement | null>): void {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const reduced = useReducedEffects();
  useEffect(() => {
    const box = scroller.current;
    if (!phone || !box || !isEntityRoute(pathname)) return;
    let start: { x: number; y: number; at: number } | null = null;
    let pulled = false;
    let gone = false;
    const page = () => pageOf(scroller);
    const down = (event: TouchEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      start = null;
      pulled = false;
      if (event.touches.length !== 1 || !target || target.closest(OWN_DRAG) || hasOpenLayer() || scrollsSideways(target, box)) return;
      start = { x: event.touches[0].clientX, y: event.touches[0].clientY, at: event.timeStamp };
    };
    const move = (event: TouchEvent) => {
      if (!start) return;
      const x = event.touches[0].clientX - start.x;
      const y = Math.abs(event.touches[0].clientY - start.y);
      if (!pulled) {
        if (y > CLAIM_PX || x < -CLAIM_PX) start = null;
        if (!start || x < CLAIM_PX || x < y * 1.5) return;
        pulled = true;
      }
      event.preventDefault();
      const node = page();
      if (node && !reduced) node.style.transform = `translateX(${Math.max(0, x - CLAIM_PX)}px)`;
    };
    const up = (event: TouchEvent) => {
      if (!start || !pulled || gone) return;
      const x = Math.max(0, event.changedTouches[0].clientX - start.x - CLAIM_PX);
      const speed = x / Math.max(1, event.timeStamp - start.at);
      const node = page();
      start = null;
      pulled = false;
      const far = event.type === "touchend" && (x > box.clientWidth * 0.36 || (speed > FLING && x > 40));
      const frames = (to: string, opacity: number) => [{ transform: `translateX(${x}px)`, opacity: 1 }, { transform: to, opacity }];
      if (!far) {
        if (node) node.style.transform = "";
        if (!reduced) node?.animate(frames("none", 1), { duration: 420, easing: spring() });
        return;
      }
      haptic("tick");
      gone = true;
      const leave = () => {
        if (node) node.style.transform = "";
        goBack(navigate, pathname);
      };
      const animation = reduced ? undefined : node?.animate(frames("translateX(100%)", 0.4), { duration: 190, easing: "cubic-bezier(.3,.4,.6,1)", fill: "forwards" });
      if (!animation) return leave();
      animation.onfinish = () => {
        animation.cancel();
        leave();
      };
    };
    box.addEventListener("touchstart", down, { passive: true });
    box.addEventListener("touchmove", move, { passive: false });
    box.addEventListener("touchend", up);
    box.addEventListener("touchcancel", up);
    return () => {
      box.removeEventListener("touchstart", down);
      box.removeEventListener("touchmove", move);
      box.removeEventListener("touchend", up);
      box.removeEventListener("touchcancel", up);
    };
  }, [navigate, pathname, reduced, scroller]);
}

/** Everything of the system design that is not a picture: the bending of the glass, the ways between pages, the feel of a touch. */
export function PureLayer({ scroller }: { scroller: RefObject<HTMLElement | null> }): JSX.Element | null {
  useTouchFeel();
  useWayBack(scroller);
  useSwipeBack(scroller);
  const reduced = useReducedEffects();
  return bends && !reduced ? <Lens /> : null;
}
