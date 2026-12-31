import { useEffect, useRef, useState, type CSSProperties, type JSX } from "react";
import { SCENE_IDS, type SceneId } from "@/ui/beta/sceneShader";
import { Icon } from "@/ui/icons/Icon";
import { calm, Figure } from "./Figure";
import type { Texts } from "./texts";
import styles from "./scenes.module.css";

/** Says when a part of the page is in view, so that nothing runs unseen. */
export function useSeen<T extends HTMLElement>(): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const watcher = new IntersectionObserver(([entry]) => setSeen(entry.isIntersecting), { threshold: 0.35 });
    watcher.observe(ref.current);
    return () => watcher.disconnect();
  }, []);
  return [ref, seen];
}

/** One figure at a time, large, and the same panel of names as in the player. */
export function Figures({ t }: { t: Texts }): JSX.Element {
  const [scene, setScene] = useState<SceneId>("david");
  return (
    <div className={styles.figures}>
      <div className={styles.podium}>
        <Figure key={scene} scene={scene} cell={4} />
      </div>
      <div className={styles.names} role="group" aria-label={t.figures.title}>
        {SCENE_IDS.map((id) => (
          <button key={id} type="button" aria-pressed={scene === id} onClick={() => setScene(id)}>
            {t.figures.names[id]}
          </button>
        ))}
      </div>
    </div>
  );
}

const WORD_MS = 430;

/** The words light up one after another, as they do with a song. */
export function Karaoke({ t }: { t: Texts }): JSX.Element {
  const [ref, seen] = useSeen<HTMLDivElement>();
  const [at, setAt] = useState(0);
  const lines = t.karaoke.lines.map((line) => line.split(" "));
  const total = lines.flat().length;
  useEffect(() => {
    if (!seen || calm()) return;
    const timer = setInterval(() => setAt((now) => (now + 1) % (total + 5)), WORD_MS);
    return () => clearInterval(timer);
  }, [seen, total]);
  let before = 0;
  return (
    <div ref={ref} className={styles.karaoke} aria-hidden="true">
      {lines.map((words, row) => {
        const from = before;
        before += words.length;
        return (
          <p key={row}>
            {words.map((word, index) => (
              <span key={index} data-lit={at >= from + index || calm() || undefined}>
                {word}{" "}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}

const SERVICES = [
  ["", "#ffcc00", 248],
  ["SoundCloud", "#ff5500", 173],
  ["VK", "#4b8dff", 312],
  ["Spotify", "#1ed760", 96],
] as const;
const COUNT_MS = 1900;

/** A pressed service hands its songs over, one row after another. */
export function Import({ t }: { t: Texts }): JSX.Element {
  const [ref, seen] = useSeen<HTMLDivElement>();
  const [service, setService] = useState(0);
  const [part, setPart] = useState(0);
  const [, colour, songs] = SERVICES[service];
  useEffect(() => {
    if (!seen) return;
    if (calm()) return setPart(1);
    const from = performance.now();
    let handle = requestAnimationFrame(function step(now) {
      const gone = Math.min(1, (now - from) / COUNT_MS);
      setPart(1 - (1 - gone) ** 2);
      if (gone < 1) handle = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(handle);
  }, [seen, service]);
  return (
    <div ref={ref} className={styles.import} style={{ "--brand": colour, "--part": part } as CSSProperties}>
      <div className={styles.services} role="group" aria-label={t.move.from}>
        {SERVICES.map(([label, dot], index) => (
          <button key={label} type="button" aria-pressed={index === service} style={{ "--dot": dot } as CSSProperties} onClick={() => setService(index)}>
            {label || t.move.yandex}
          </button>
        ))}
      </div>
      <ul key={service} aria-hidden="true">
        {t.move.lists.map((list, index) => (
          <li key={list} data-done={part > (index + 0.7) / t.move.lists.length || undefined}>
            <span style={{ "--turn": `${service * 70 + index * 47}deg` } as CSSProperties} />
            <b>{list}</b>
            <Icon name="check" size={18} />
          </li>
        ))}
      </ul>
      <p>
        {t.move.found} <b>{Math.round(songs * part)}</b>
      </p>
      <i aria-hidden="true" />
    </div>
  );
}
