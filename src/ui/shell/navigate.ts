import { flushSync } from "react-dom";
import type { NavigateFunction } from "react-router-dom";
import { reducedEffectsNow } from "../effects";
import { DURATION_MS, EASE } from "../motion";
import { phone } from "../ports/platform";
import { spring } from "../pure/spring";

export const ENTITY_ROUTES = ["/library/playlist", "/artist", "/collection", "/stats/track", "/stats/artist"];

export type NavItem = "home" | "library" | "search" | "recognize" | "stats";

export function isEntityRoute(pathname: string): boolean {
  return ENTITY_ROUTES.includes(pathname);
}

export function activeNav(pathname: string): NavItem | null {
  if (pathname === "/") return "home";
  if (pathname.startsWith("/stats")) return "stats";
  if (pathname === "/library" || isEntityRoute(pathname)) return "library";
  if (pathname === "/search") return "search";
  if (pathname === "/recognize") return "recognize";
  return null;
}

let boundNavigate: NavigateFunction | null = null;

export function bindNavigate(navigate: NavigateFunction): void {
  boundNavigate = navigate;
}

export function goTo(href: string): void {
  if (boundNavigate) navigateWithTransition(boundNavigate, href);
}

// Animates the live page rather than a view transition: a page snapshot paints above the player and hides its glass
const PAGE_IN: Keyframe[] = [
  { opacity: 0, transform: "translateY(16px) scale(.986)" },
  { opacity: 1, transform: "none" },
];

/** The system design: a page inside a section is pushed in from the right, a section takes the place of another. */
function moveIn(to: string): [Keyframe[], KeyframeAnimationOptions] {
  const inside = isEntityRoute(to.split("?")[0]);
  const from = inside ? `translateX(${phone ? "42%" : "30px"})` : "scale(.985)";
  return [
    [{ opacity: 0, transform: from }, { opacity: 1, transform: "none" }],
    { duration: inside && phone ? 480 : 340, easing: spring() },
  ];
}

let searchMotion: Animation | undefined;

export function navigateWithTransition(navigate: NavigateFunction, to: string, replace = false): void {
  const button = document.querySelector<HTMLElement>('a[data-nav="search"]');
  const viewport = document.querySelector<HTMLElement>("[data-page]")?.parentElement;
  const opening = to.split("?")[0] === "/search";
  const closing = button?.hasAttribute("aria-current") && !opening;
  searchMotion?.cancel();
  searchMotion = undefined;
  if (button && viewport?.animate && (opening || closing) && !reducedEffectsNow()) {
    const icon = button.getBoundingClientRect();
    const box = viewport.getBoundingClientRect();
    const x = icon.left + icon.width / 2 - box.left;
    const y = icon.top + icon.height / 2 - box.top;
    const origin = x + "px " + y + "px";
    const small = { transformOrigin: origin, transform: "scale(.055)", opacity: 0, borderRadius: "50%" };
    const large = { transformOrigin: origin, transform: "scale(1)", opacity: 1, borderRadius: "0%" };
    const commit = () => flushSync(() => void navigate(to, { replace }));
    if (opening) commit();
    const animation = viewport.animate(opening ? [small,large] : [large,small], {
      duration: opening ? 380 : 260,
      easing: opening ? "cubic-bezier(.2,.8,.2,1)" : "cubic-bezier(.45,0,.8,.35)",
    });
    searchMotion = animation;
    animation.onfinish = () => {
      if (searchMotion !== animation) return;
      searchMotion = undefined;
      if (closing && button.isConnected && button.hasAttribute("aria-current")) commit();
    };
    return;
  }
  flushSync(() => void (replace ? navigate(to, { replace }) : navigate(to)));
  if (reducedEffectsNow()) return;
  if (document.documentElement.dataset.interface === "pure") return void document.querySelector<HTMLElement>("[data-page]")?.animate?.(...moveIn(to));
  document.querySelector<HTMLElement>("[data-page]")?.animate?.(to === "/profile" ? [{ opacity: 0 }, { opacity: 1 }] : PAGE_IN, { duration: DURATION_MS.page, easing: `cubic-bezier(${EASE.out.join(", ")})` });
}
