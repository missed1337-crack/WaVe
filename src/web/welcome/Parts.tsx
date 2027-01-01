import { useEffect, useMemo, useRef, useState, type CSSProperties, type JSX, type RefObject } from "react";
import { BUILT_IN_PRESETS, EQ_FREQUENCIES, FLAT } from "@/features/sound/lib/eq";
import { SCENE_IDS, type SceneId } from "@/ui/beta/sceneShader";
import type { Shape } from "@/ui/swarm/swarmStore";
import { PALE, Place } from "./Field";
import { calm } from "./motion";
import type { Texts } from "./texts";
import styles from "./parts.module.css";

const RED = [0.93, 0.12, 0.23];
const GOLD = [1, 0.72, 0.32];
const BLUE = [0.3, 0.52, 1];
const TINTS: Partial<Record<SceneId, readonly number[]>> = { skull: RED, petals: RED, planet: BLUE, helmet: GOLD, amphora: GOLD, temple: GOLD };

/** Says when a part of the page is in view, so that nothing runs unseen. */
function useSeen<T extends HTMLElement>(): [RefObject<T | null>, boolean] {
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

interface WordsProps<T extends string> {
  label: string;
  items: readonly (readonly [T, string])[];
  value: T | null;
  onPick(id: T): void;
}

/** Large words to choose from, as everywhere in the player. */
function Words<T extends string>({ label, items, value, onPick }: WordsProps<T>): JSX.Element {
  return (
    <div className={styles.words} role="group" aria-label={label}>
      {items.map(([id, name]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onPick(id)}>
          {name}
        </button>
      ))}
    </div>
  );
}

/** A pressed name makes the swarm of the page into that figure. */
export function Figures({ t }: { t: Texts }): JSX.Element {
  const [scene, setScene] = useState<SceneId>("david");
  const shape = useMemo<Shape>(() => ({ kind: "scene", scene }), [scene]);
  return (
    <div className={styles.figures}>
      <Place className={styles.podium} shape={shape} tint={TINTS[scene] ?? PALE} />
      <div className={styles.side}>
        <h2>{t.figures.title}</h2>
        <p>{t.figures.text}</p>
        <Words<SceneId> label={t.figures.title} items={SCENE_IDS.map((id) => [id, t.figures.names[id]] as const)} value={scene} onPick={setScene} />
      </div>
    </div>
  );
}

const MOST = 12;
const PRESETS = ["flat", "bass_boost", "phonk", "vocal", "nightcore"] as const;
type Preset = (typeof PRESETS)[number];
const gainsOf = (id: Preset): readonly number[] => (id === "flat" ? FLAT : BUILT_IN_PRESETS[id]);
const named = (hz: number) => (hz < 1000 ? String(hz) : `${hz / 1000}k`);

/** The ten bands. They show what a preset does; the sound itself is in the player. */
export function Equalizer({ t }: { t: Texts }): JSX.Element {
  const [gains, setGains] = useState<readonly number[]>(BUILT_IN_PRESETS.bass_boost);
  const preset = PRESETS.find((id) => gainsOf(id).every((gain, index) => gain === gains[index])) ?? null;
  return (
    <div className={styles.sound}>
      <h2>{t.sound.title}</h2>
      <Words<Preset>
        label={t.sound.presets}
        items={PRESETS.map((id) => [id, t.sound.names[id]] as const)}
        value={preset}
        onPick={(id) => setGains(gainsOf(id))}
      />
      <div className={styles.bands}>
        {EQ_FREQUENCIES.map((hz, index) => (
          <label key={hz} style={{ "--part": (gains[index] + MOST) / (MOST * 2), "--index": index } as CSSProperties}>
            <i aria-hidden="true" />
            <input
              type="range"
              min={-MOST}
              max={MOST}
              value={gains[index]}
              aria-label={`${named(hz)} Hz`}
              onChange={(event) => setGains(gains.map((gain, band) => (band === index ? Number(event.target.value) : gain)))}
            />
            <span aria-hidden="true">{named(hz)}</span>
          </label>
        ))}
      </div>
      <p>{t.sound.text}</p>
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

const SERVICES = ["yandex", "vk", "soundcloud", "spotify"] as const;
type Service = (typeof SERVICES)[number];
const SIGNS: Record<Service, string> = { yandex: "Яндекс", vk: "VK", soundcloud: "SoundCloud", spotify: "Spotify" };

/** The swarm writes the name of the service the music comes from. */
export function Import({ t }: { t: Texts }): JSX.Element {
  const [service, setService] = useState<Service>("yandex");
  const shape = useMemo<Shape>(() => ({ kind: "words", text: SIGNS[service] }), [service]);
  return (
    <div className={styles.import}>
      <h2>{t.move.title}</h2>
      <Place className={styles.sign} shape={shape} />
      <Words<Service> label={t.move.from} items={SERVICES.map((id) => [id, t.move.names[id]] as const)} value={service} onPick={setService} />
      <p>{t.move.text}</p>
    </div>
  );
}
