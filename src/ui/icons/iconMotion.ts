import { useEffect } from "react";
import { motionNow, useEffectsStore } from "../effects";
import "./icons.css";

const CONTROLS = 'button, a, [role="tab"], [role^="menuitem"], [role="link"], [role="option"], label';
/** Between one icon and the next when a whole panel comes to life. */
const STEP_MS = 38;
const MOST = 14;
const IDLE_MS = 2600;

/** Lets an icon make its movement once; the movements themselves are in icons.css. */
export function playIcon(icon: Element): void {
  if (icon.hasAttribute("data-play") || typeof icon.getAnimations !== "function") return;
  icon.setAttribute("data-play", "");
  void Promise.allSettled(icon.getAnimations({ subtree: true }).map((animation) => animation.finished)).then(() => icon.removeAttribute("data-play"));
}

/** The icons of a panel that has just opened move one after another. */
export function playIcons(panel: Element | null, delay = 120): void {
  if (!panel || motionNow() === "none" || motionNow() === "little") return;
  [...panel.querySelectorAll("svg[data-icon]")].slice(0, MOST).forEach((icon, at) => window.setTimeout(() => icon.isConnected && playIcon(icon), delay + at * STEP_MS));
}

/** Icons move when their button is pointed at, reached by the keyboard or pressed. */
export function useIconMotion(): void {
  const level = useEffectsStore((state) => state.motion);
  const reduced = useEffectsStore((state) => state.reduce);
  useEffect(() => {
    if (level === "none" || reduced) return;
    let on: Element | null = null;
    const wake = (target: EventTarget | null) => {
      const control = target instanceof Element ? target.closest(CONTROLS) : null;
      if (control === on) return;
      on = control;
      if (!control || motionNow() === "none") return;
      const icons = control.querySelectorAll("svg[data-icon]");
      // a card with many buttons in it is not a button with an icon
      if (icons.length <= 2) icons.forEach(playIcon);
    };
    const over = (event: PointerEvent) => event.pointerType === "mouse" && wake(event.target);
    const down = (event: PointerEvent) => {
      on = null;
      wake(event.target);
    };
    const focus = (event: FocusEvent) => event.target instanceof Element && event.target.matches(":focus-visible") && wake(event.target);
    document.addEventListener("pointerover", over, { passive: true });
    document.addEventListener("pointerdown", down, { passive: true });
    document.addEventListener("focusin", focus);
    // with a lot of motion an icon of the menu or the player moves now and then by itself
    const idle =
      level !== "lots"
        ? 0
        : window.setInterval(() => {
            if (document.hidden) return;
            const all = document.querySelectorAll(':is([data-zone="menu"], [data-zone="player"], [data-zone="popups"]) svg[data-icon]');
            if (all.length > 0) playIcon(all[Math.floor(Math.random() * all.length)]);
          }, IDLE_MS);
    return () => {
      window.clearInterval(idle);
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("focusin", focus);
    };
  }, [level, reduced]);
}
