import { useEffect, useRef, type JSX } from "react";
import { motionNow, reducedEffectsNow, type Motion } from "../effects";
import { usePlayerStore } from "../ports/player";
import { onWeb, phone } from "../ports/platform";
import { setLight } from "../ports/theme";
import { GLOWS, MOON, useBetaLook, useBetaShown } from "./betaStore";
import { watchLenses } from "./lens";
import styles from "./beta.module.css";

interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  turn: number;
  petal: boolean;
}

const TAU = Math.PI * 2;
const RING = 26;
const PETALS = 22;
const FEW_RING = 10;
const FEW_PETALS = 8;
const MAX_BITS = 260;
const TILTS = "[data-mix], [data-song], [data-flip], [data-tilt]";
const TILT_DEG = 9;
/** A finger covers a part of the picture and has no hover, so it turns the picture further. */
const TILT_TOUCH_DEG = 26;
const TILT_SHARE: Record<Motion, number> = { none: 0, little: 0.5, usual: 1, lots: 1.7 };

const ring = (x: number, y: number, few: boolean): Bit[] => {
  const count = few ? FEW_RING : RING;
  return Array.from({ length: count }, (_, at) => {
    const angle = (at / count) * TAU;
    const speed = few ? 80 : 95 + (at % 2) * 55;
    return { x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, age: 0, life: few ? 0.4 : 0.55, size: few ? 1.1 : 1.5, turn: 0, petal: false };
  });
};

const bloom = (x: number, y: number, few: boolean): Bit[] =>
  Array.from({ length: few ? FEW_PETALS : PETALS }, () => {
    const angle = Math.random() * TAU;
    const speed = 60 + Math.random() * 190;
    return {
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 130,
      age: 0,
      life: 1.2 + Math.random() * 0.9,
      size: 5 + Math.random() * 7,
      turn: Math.random() * TAU,
      petal: true,
    };
  });

/** Rings of dots under a press and petals after a like. The canvas sleeps while there is nothing to draw. */
function useSparks(canvasRef: React.RefObject<HTMLCanvasElement | null>): void {
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    let bits: Bit[] = [];
    let handle = 0;
    let last = 0;
    let ink = "#fff";

    const draw = (at: number) => {
      const seconds = Math.min(0.3, last ? (at - last) / 1000 : 0.016);
      last = at;
      context.clearRect(0, 0, canvas.width, canvas.height);
      bits = bits.filter((bit) => (bit.age += seconds) < bit.life);
      for (const bit of bits) {
        const left = 1 - bit.age / bit.life;
        const drag = Math.exp(-seconds * (bit.petal ? 1.7 : 3.6));
        bit.vx *= drag;
        bit.vy = bit.vy * drag + (bit.petal ? 210 * seconds : 0);
        bit.x += bit.vx * seconds;
        bit.y += bit.vy * seconds;
        context.globalAlpha = Math.min(1, left * 1.6);
        if (!bit.petal) {
          context.fillStyle = ink;
          context.beginPath();
          context.arc(bit.x, bit.y, bit.size * left + 0.3, 0, TAU);
          context.fill();
          continue;
        }
        bit.turn += seconds * (2 + bit.vx * 0.02);
        context.save();
        context.translate(bit.x, bit.y);
        context.rotate(bit.turn);
        context.scale(1, 0.35 + 0.65 * Math.abs(Math.sin(bit.turn * 1.4)));
        context.fillStyle = bit.size > 8 ? "#ef2746" : "#ff6078";
        context.beginPath();
        context.moveTo(0, -bit.size);
        context.bezierCurveTo(bit.size, -bit.size, bit.size, bit.size * 0.6, 0, bit.size);
        context.bezierCurveTo(-bit.size, bit.size * 0.6, -bit.size, -bit.size, 0, -bit.size);
        context.fill();
        context.restore();
      }
      if (bits.length > 0) handle = requestAnimationFrame(draw);
      else {
        handle = 0;
        last = 0;
        context.clearRect(0, 0, canvas.width, canvas.height);
      }
    };
    const add = (make: (x: number, y: number, few: boolean) => Bit[], x: number, y: number) => {
      const { sparks } = useBetaLook.getState();
      if (sparks === "off" || reducedEffectsNow() || motionNow() === "little") return;
      const more = make(x, y, sparks === "few");
      bits = [...bits, ...more].slice(-MAX_BITS);
      if (handle) return;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(window.innerWidth * ratio);
      canvas.height = Math.round(window.innerHeight * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      ink = getComputedStyle(document.documentElement).getPropertyValue("--n-ink").trim() || "#fff";
      handle = requestAnimationFrame(draw);
    };
    const press = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target.closest("button, a, [role=button], [role=link], [role=menuitem]") : null;
      if (target && event.button === 0) add(ring, event.clientX, event.clientY);
    };
    let wait = 0;
    const like = (event: MouseEvent) => {
      const button = event.target instanceof Element ? event.target.closest("button") : null;
      if (!button || button.hasAttribute("data-liked")) return;
      window.clearTimeout(wait);
      wait = window.setTimeout(() => {
        if (!button.isConnected || !button.hasAttribute("data-liked")) return;
        const box = button.getBoundingClientRect();
        add(bloom, box.left + box.width / 2, box.top + box.height / 2);
      }, 90);
    };
    document.addEventListener("pointerdown", press, true);
    document.addEventListener("click", like, true);
    return () => {
      cancelAnimationFrame(handle);
      window.clearTimeout(wait);
      document.removeEventListener("pointerdown", press, true);
      document.removeEventListener("click", like, true);
    };
  }, [canvasRef]);
}

/** Covers lean towards the pointer; on a phone they are turned by the finger that rests on them. */
function useTilt(): void {
  useEffect(() => {
    let turned = TILT_DEG;
    let held: HTMLElement | null = null;
    let handle = 0;
    let at = { x: 0, y: 0 };
    const let_go = () => {
      held?.removeAttribute("data-leaning");
      held = null;
    };
    const lean = () => {
      handle = 0;
      if (!held?.isConnected) return;
      const box = held.getBoundingClientRect();
      const x = (at.x - box.left) / box.width - 0.5;
      const y = (at.y - box.top) / box.height - 0.5;
      held.style.setProperty("--lean-x", `${(-y * turned).toFixed(2)}deg`);
      held.style.setProperty("--lean-y", `${(x * turned).toFixed(2)}deg`);
    };
    const move = (event: PointerEvent) => {
      if (reducedEffectsNow()) return let_go();
      turned = event.pointerType === "mouse" ? TILT_DEG * TILT_SHARE[motionNow()] : TILT_TOUCH_DEG;
      const card = event.target instanceof Element ? event.target.closest<HTMLElement>(TILTS) : null;
      if (card !== held) {
        let_go();
        held = card;
        card?.setAttribute("data-leaning", "");
      }
      at = { x: event.clientX, y: event.clientY };
      if (held && !handle) handle = requestAnimationFrame(lean);
    };
    const lifted = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") let_go();
    };
    document.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerdown", move, { passive: true });
    document.addEventListener("pointerup", lifted);
    document.addEventListener("pointercancel", lifted);
    document.documentElement.addEventListener("pointerleave", let_go);
    return () => {
      cancelAnimationFrame(handle);
      let_go();
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerdown", move);
      document.removeEventListener("pointerup", lifted);
      document.removeEventListener("pointercancel", lifted);
      document.documentElement.removeEventListener("pointerleave", let_go);
    };
  }, []);
}

const PANES = "[data-zone][data-lens], [data-island], [data-pane-rim]";

/** Tells every pane of glass where the pointer is, so the light on its edge follows. */
function useRimLight(): void {
  useEffect(() => {
    let handle = 0;
    let at = { x: 0, y: 0 };
    const shine = () => {
      handle = 0;
      const panes = [...document.querySelectorAll<HTMLElement>(PANES)].map((pane) => ({ pane, box: pane.getBoundingClientRect() }));
      for (const { pane, box } of panes) {
        pane.style.setProperty("--rim-x", `${Math.round(at.x - box.left)}px`);
        pane.style.setProperty("--rim-y", `${Math.round(at.y - box.top)}px`);
      }
    };
    const move = (event: PointerEvent) => {
      if (
        event.pointerType !== "mouse" ||
        reducedEffectsNow() ||
        motionNow() === "none" ||
        document.documentElement.dataset.glass === "none" ||
        !useBetaLook.getState().rim
      )
        return;
      at = { x: event.clientX, y: event.clientY };
      if (!handle) handle = requestAnimationFrame(shine);
    };
    document.addEventListener("pointermove", move, { passive: true });
    return () => {
      cancelAnimationFrame(handle);
      document.removeEventListener("pointermove", move);
    };
  }, []);
}

const SPRING = "cubic-bezier(.2,1.3,.35,1)";

/** The next song lets its cover appear in the player and lifts its name in. */
function useSongTurn(): void {
  const id = usePlayerStore((state) => state.currentTrack?.id);
  const before = useRef(id);
  useEffect(() => {
    if (before.current === id) return;
    before.current = id;
    if (!id || reducedEffectsNow()) return;
    for (const player of document.querySelectorAll("[data-island]")) {
      const cover = player.querySelector("img")?.parentElement;
      cover?.animate(
        [
          { opacity: 0, transform: "scale(.88)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 460, easing: "cubic-bezier(.16,1,.3,1)" },
      );
      const words = player.querySelector("[data-island-title]")?.parentElement ?? cover?.nextElementSibling;
      words?.animate(
        [
          { opacity: 0, transform: "translateY(12px)", filter: "blur(6px)" },
          { opacity: 1, transform: "none", filter: "none" },
        ],
        { duration: 520, delay: 90, fill: "backwards", easing: "cubic-bezier(.16,1,.3,1)" },
      );
    }
  }, [id]);
}

function Effects(): JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null);
  useSparks(canvas);
  useTilt();
  useRimLight();
  useSongTurn();
  return <canvas ref={canvas} className={styles.sparks} aria-hidden="true" />;
}

// only Chromium bends what is behind a pane
export const bends = !onWeb || "chrome" in window;

/** Marks the page with the chosen glass and carries everything that moves over it. */
export function BetaLayer(): JSX.Element {
  const { glass, glow, rim } = useBetaShown();
  useEffect(() => {
    document.documentElement.toggleAttribute("data-no-rim", !rim);
    return () => document.documentElement.removeAttribute("data-no-rim");
  }, [rim]);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.glass = glass;
    root.toggleAttribute("data-bends", bends);
    const colour = GLOWS[glow];
    if (colour) root.style.setProperty("--beta-glow", colour);
    setLight(colour ?? MOON);
    return () => {
      delete root.dataset.glass;
      root.removeAttribute("data-bends");
      root.style.removeProperty("--beta-glow");
      setLight(null);
    };
  }, [glass, glow]);
  return (
    <>
      {bends && glass === "clear" ? <Lens /> : null}
      <Effects />
    </>
  );
}

export function Lens(): JSX.Element {
  const root = useRef<SVGSVGElement>(null);
  useEffect(() => (root.current ? watchLenses(root.current, phone) : undefined), []);
  return <svg ref={root} className={styles.lens} aria-hidden="true" />;
}
