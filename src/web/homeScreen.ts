/** An icon added since the status bar has its own place starts the page at this address; see web/public/manifest.webmanifest. */
const OWN_BAR = "bar";
const LEAST_PX = 20;
const MOST_PX = 100;

export interface Screenful {
  /** Opened by an icon on an iPhone's Home Screen. */
  standalone: boolean;
  search: string;
  screen: { width: number; height: number };
  inner: { width: number; height: number };
}

/**
 * Under a see-through status bar Safari lays the page out too short by that bar's height and lets nothing be drawn
 * in what is left below: only the page's colour shows there (WebKit bug 313800). The height of <html> in vite.web.config.ts
 * makes it give the page the whole screen within a second; this is for that second, and for where it does not.
 */
export function cutShort({ standalone, search, screen, inner }: Screenful): boolean {
  if (!standalone || inner.width > inner.height || new URLSearchParams(search).has(OWN_BAR)) return false;
  const missing = Math.max(screen.width, screen.height) - inner.height;
  return missing >= LEAST_PX && missing <= MOST_PX;
}

/** Marks the page while it is cut short, so its lower edge can melt into the strip and the tabs take the freed place. */
export function watchHomeScreen(): void {
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (!standalone) return;
  const measure = () => {
    const short = cutShort({ standalone, search: location.search, screen, inner: { width: innerWidth, height: innerHeight } });
    document.documentElement.toggleAttribute("data-short", short);
  };
  measure();
  window.addEventListener("resize", measure);
  // <html> is higher than a page that is still short: a finger must not pull it up, the keyboard may
  window.addEventListener("scroll", () => {
    const typing = document.activeElement?.matches("input, textarea, [contenteditable]");
    if (document.documentElement.hasAttribute("data-short") && scrollY > 0 && !typing) scrollTo(0, 0);
  });
  // the first size after a start or a return may be an old one
  const settle = () => [0, 300, 1200, 2500].forEach((wait) => setTimeout(measure, wait));
  window.addEventListener("pageshow", settle);
  document.addEventListener("visibilitychange", () => document.hidden || settle());
}
