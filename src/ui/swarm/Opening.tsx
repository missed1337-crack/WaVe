import { useEffect, useState, type JSX } from "react";
import { reducedEffectsNow } from "../effects";
import { WAVE_MARK } from "../ports/theme";
import { isWindowVisible } from "../ports/window";
import { SwarmAnchor } from "./SwarmAnchor";
import { blowSwarm, useSwarm } from "./swarmStore";
import styles from "./Opening.module.css";

/** The app is drawn for the first time under the sheet; the grains start once the window runs evenly. */
const EVEN_FRAMES = 7;
const EVEN_MS = 30;
const LONGEST_WAIT_MS = 1600;
const SHOWN_MS = 1500;
const LEAVING_MS = 900;
const FONT_MS = 500;
const ABOVE_ALL = 100;

type Stage = "mark" | "word" | "leaving" | "over";

/** Once in the life of the window. */
let seen = false;

const fontReady = (): Promise<unknown> =>
  Promise.race([document.fonts?.load('800 100px "WaVe Sans"', "WaVe") ?? Promise.resolve(), new Promise((resolve) => setTimeout(resolve, FONT_MS))]);

function whenEven(go: () => void): () => void {
  const start = performance.now();
  let last = start;
  let even = 0;
  let handle = requestAnimationFrame(function step(at) {
    even = at - last < EVEN_MS ? even + 1 : 0;
    last = at;
    if (even >= EVEN_FRAMES || at - start > LONGEST_WAIT_MS) return go();
    handle = requestAnimationFrame(step);
  });
  return () => cancelAnimationFrame(handle);
}

/** WaVe starts: its mark bursts into grains, they gather into the name, a press or the time blows it apart, and the app comes out from under it. */
export function Opening(): JSX.Element | null {
  const alive = useSwarm((state) => state.alive);
  const [stage, setStage] = useState<Stage>(() => (seen || reducedEffectsNow() || !isWindowVisible() ? "over" : "mark"));
  const starting = stage === "mark";

  useEffect(() => {
    if (!starting) return;
    seen = true;
    let live = true;
    // without the swarm there is nothing to show
    const stop = whenEven(() => {
      if (!alive) return setStage("over");
      void fontReady().then(() => live && setStage("word"));
    });
    return () => {
      live = false;
      stop();
    };
  }, [starting, alive]);

  useEffect(() => {
    const root = document.documentElement;
    if (stage === "over") return void delete root.dataset.opening;
    root.dataset.opening = stage;
    if (stage !== "word") {
      if (stage !== "leaving") return;
      const end = setTimeout(() => setStage("over"), LEAVING_MS);
      return () => clearTimeout(end);
    }
    const leave = (event?: Event) => {
      const at = event instanceof PointerEvent ? event : { clientX: window.innerWidth / 2, clientY: window.innerHeight / 2 };
      blowSwarm({ x: at.clientX, y: at.clientY, force: 2.4 });
      setStage("leaving");
    };
    const timer = setTimeout(leave, SHOWN_MS);
    window.addEventListener("pointerdown", leave);
    window.addEventListener("keydown", leave);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", leave);
      window.removeEventListener("keydown", leave);
    };
  }, [stage]);

  useEffect(() => () => void delete document.documentElement.dataset.opening, []);

  if (stage === "over") return null;
  return (
    <div className={styles.opening} data-stage={stage} aria-hidden="true">
      <svg className={styles.mark} viewBox="0 0 1024 1024">
        <path d={WAVE_MARK} fillRule="evenodd" />
      </svg>
      {stage === "mark" ? <SwarmAnchor key="mark" shape={{ kind: "scene", scene: "dust" }} rank={ABOVE_ALL} className={styles.seed} /> : null}
      {stage === "word" ? <SwarmAnchor key="word" shape={{ kind: "words", text: "WaVe" }} rank={ABOVE_ALL} className={styles.word} /> : null}
    </div>
  );
}
