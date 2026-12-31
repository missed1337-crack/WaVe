import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type JSX, type KeyboardEvent, type ReactNode } from "react";
import { SCENE_IDS, type SceneId } from "@/ui/beta/sceneShader";
import { Icon } from "@/ui/icons/Icon";
import type { IconName } from "@/ui/icons";
import logo from "@/wave.png";
import { Equalizer } from "./Equalizer";
import { calm, Figure, narrow } from "./Figure";
import { useSeen } from "./Scenes";
import { toggleSong, useSong } from "./song";
import { Cover } from "./Stage";
import type { Texts } from "./texts";
import styles from "./demo.module.css";

const SCREENS = ["home", "library", "stats", "sound", "look", "search"] as const;
type Screen = (typeof SCREENS)[number];
const ICONS: Record<Screen, IconName> = { home: "home", library: "library", stats: "stats", sound: "equalizer", look: "palette", search: "search" };
const GLOWS = ["#1d6dff", "#ff1f3d", "#9a4dff", "#ffb02e", "#3ddc84", "#c9cdd8"];
const WEEK = [42, 65, 38, 88, 57, 96, 74];
const SPEEDS = [1, 1.25, 0.85];
/** The song of the page stands first in every list; it is the one that can be played here. */
const OWN = 0;
const TYPE_MS = 95;
const NOTE_MS = 3200;

interface Row {
  title: string;
  artist: string;
  time: string;
}

/** A small working copy of the player: every menu opens, and its play button plays the song of the page. */
export function Demo({ t, onOpen }: { t: Texts; onOpen(): void }): JSX.Element {
  const [ref, seen] = useSeen<HTMLDivElement>();
  const song = useSong();
  const [form, setForm] = useState<"pc" | "phone">(() => (narrow().matches ? "phone" : "pc"));
  const [screen, setScreen] = useState<Screen>("home");
  const [scene, setScene] = useState<SceneId>("david");
  const [glow, setGlow] = useState(GLOWS[0]);
  const [menu, setMenu] = useState(false);
  const [mood, setMood] = useState(0);
  /** The mix that is open in place of the liked songs. */
  const [mix, setMix] = useState<number | null>(null);
  const [liked, setLiked] = useState<ReadonlySet<number>>(new Set([0, 1, 3, 4]));
  const [burst, setBurst] = useState(0);
  const [speed, setSpeed] = useState(0);
  const [saved, setSaved] = useState<"no" | "now" | "yes">("no");
  const [note, setNote] = useState("");
  const [asked, setAsked] = useState("");
  const [typed, setTyped] = useState(false);
  const menuId = useId();
  const more = useRef<HTMLButtonElement>(null);

  const rows: Row[] = useMemo(
    () => [{ title: song.title, artist: song.artist, time: "1:34" }, ...t.play.songs.map(([title, artist, time]) => ({ title, artist, time }))],
    [song.title, song.artist, t],
  );
  const found = rows.map((row, index) => ({ ...row, index })).filter((row) => `${row.title} ${row.artist}`.toLowerCase().includes(asked.trim().toLowerCase()));

  useEffect(() => {
    const width = narrow();
    const fit = () => setForm(width.matches ? "phone" : "pc");
    width.addEventListener("change", fit);
    return () => width.removeEventListener("change", fit);
  }, []);

  // the first visit to the search types for the visitor, until they do it themselves
  useEffect(() => {
    if (screen !== "search" || typed || !seen) return;
    const sample = t.play.sample;
    if (calm()) return setAsked(sample);
    let length = 0;
    const timer = setInterval(() => {
      length += 1;
      setAsked(sample.slice(0, length));
      if (length >= sample.length) clearInterval(timer);
    }, TYPE_MS);
    return () => clearInterval(timer);
  }, [screen, typed, seen, t]);

  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(""), NOTE_MS);
    return () => clearTimeout(timer);
  }, [note]);

  useEffect(() => {
    if (saved !== "now") return;
    const timer = setTimeout(() => setSaved("yes"), 1800);
    return () => clearTimeout(timer);
  }, [saved]);

  const go = (to: Screen) => {
    setScreen(to);
    setMix(null);
    setMenu(false);
  };
  const like = (index: number) => {
    const next = new Set(liked);
    if (!next.delete(index)) {
      next.add(index);
      setBurst((count) => count + 1);
    }
    setLiked(next);
  };
  const press = (index: number) => (index === OWN ? void toggleSong() : setNote(t.play.only));
  const escape = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !menu) return;
    setMenu(false);
    more.current?.focus();
  };

  const heart = (index: number) => (
    <button type="button" className={styles.heart} aria-label={t.play.like} aria-pressed={liked.has(index)} onClick={() => like(index)}>
      <Icon name={liked.has(index) ? "liked" : "like"} size={20} />
    </button>
  );
  const list = (shown: (Row & { index: number })[]) => (
    <ul className={styles.rows}>
      {shown.map(({ title, artist, time, index }) => (
        <li key={index} data-on={(index === OWN && song.playing) || undefined}>
          <button type="button" onClick={() => press(index)}>
            <span className={styles.art} style={{ "--turn": `${index * 57}deg` } as CSSProperties}>
              {index === OWN ? <Cover /> : null}
              {index === OWN && song.playing ? (
                <span className={styles.beats}>
                  <i />
                  <i />
                  <i />
                </span>
              ) : null}
            </span>
            <span className={styles.names}>
              <b>{title}</b>
              <small>{artist}</small>
            </span>
            <time>{time}</time>
          </button>
          {heart(index)}
        </li>
      ))}
    </ul>
  );
  const all = rows.map((row, index) => ({ ...row, index }));

  const pages: Record<Screen, () => ReactNode> = {
    home: () => (
      <div className={styles.home}>
        <Figure key={scene} scene={scene} cell={4} className={styles.figure} />
        <h3>{t.play.wave}</h3>
        <div className={styles.start}>
          <button type="button" className={styles.listen} onClick={() => void toggleSong()}>
            <Icon name={song.playing ? "pause" : "play"} size={20} />
            {song.playing ? t.demo.pause : t.play.listen}
          </button>
          <div className={styles.moods} role="group" aria-label={t.play.mood}>
            {t.play.moods.map((name, index) => (
              <button key={name} type="button" aria-pressed={mood === index} onClick={() => setMood(index)}>
                {name}
              </button>
            ))}
          </div>
        </div>
        <div className={styles.mixes}>
          {t.play.mixes.map((name, index) => (
            <button
              key={name}
              type="button"
              style={{ "--turn": `${index * 74 + mood * 50}deg` } as CSSProperties}
              onClick={() => {
                go("library");
                setMix(index);
              }}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
    ),
    search: () => (
      <div className={styles.page}>
        <label className={styles.field}>
          <Icon name="search" size={24} />
          <input
            value={asked}
            placeholder={t.play.search}
            aria-label={t.play.search}
            onFocus={() => setTyped(true)}
            onChange={(event) => {
              setTyped(true);
              setAsked(event.target.value);
            }}
          />
        </label>
        {found.length > 0 ? list(found) : <p className={styles.none}>{t.play.none}</p>}
      </div>
    ),
    library: () => (
      <div className={styles.page}>
        <h3>{mix === null ? t.play.liked : t.play.mixes[mix]}</h3>
        <p className={styles.under}>{t.play.count(mix === null ? liked.size : all.length)}</p>
        {list(mix === null ? all.filter((row) => liked.has(row.index)) : [...all.slice(0, 1), ...all.slice(mix + 1), ...all.slice(1, mix + 1)])}
      </div>
    ),
    stats: () => (
      <div className={styles.page}>
        <h3>{t.play.stats}</h3>
        <p className={styles.big}>
          {t.play.hours} <small>{t.play.week}</small>
        </p>
        <div className={styles.days} aria-hidden="true">
          {WEEK.map((share, index) => (
            <span key={index} style={{ "--high": `${share}%`, "--late": `${index * 60}ms` } as CSSProperties}>
              <i />
              {t.play.days[index]}
            </span>
          ))}
        </div>
      </div>
    ),
    sound: () => (
      <div className={styles.page}>
        <h3>{t.sound.title}</h3>
        <Equalizer t={t} />
      </div>
    ),
    look: () => (
      <div className={styles.page}>
        <h3>{t.play.look}</h3>
        <div className={styles.preview}>
          <Figure key={scene} scene={scene} cell={4} />
        </div>
        <div className={styles.glows} role="group" aria-label={t.play.glow}>
          {GLOWS.map((colour) => (
            <button
              key={colour}
              type="button"
              aria-label={`${t.play.glow} ${colour}`}
              aria-pressed={glow === colour}
              style={{ "--dot": colour } as CSSProperties}
              onClick={() => setGlow(colour)}
            />
          ))}
        </div>
        <div className={styles.scenes} role="group" aria-label={t.figures.title}>
          {SCENE_IDS.map((id) => (
            <button key={id} type="button" aria-pressed={scene === id} onClick={() => setScene(id)}>
              {t.figures.names[id]}
            </button>
          ))}
        </div>
      </div>
    ),
  };

  const part = song.durationMs > 0 ? song.positionMs / song.durationMs : 0;
  const bar = SCREENS.map((id) => (
    <button key={id} type="button" data-to={id} aria-label={t.play.screens[id]} aria-current={screen === id ? "page" : undefined} onClick={() => go(id)}>
      <Icon name={ICONS[id]} size={24} />
      <span>{t.play.screens[id]}</span>
    </button>
  ));

  return (
    <div ref={ref} className={styles.demo}>
      <div className={styles.forms} role="group" aria-label={t.play.form}>
        {(["pc", "phone"] as const).map((id) => (
          <button key={id} type="button" aria-pressed={form === id} onClick={() => setForm(id)}>
            {t.play.forms[id]}
          </button>
        ))}
      </div>
      <div
        className={styles.app}
        data-form={form}
        data-screen={screen}
        style={{ "--glow": glow, "--at": SCREENS.indexOf(screen) } as CSSProperties}
        data-playing={song.playing || undefined}
        onKeyDown={escape}
      >
        <div className={styles.light} aria-hidden="true" />
        <nav className={styles.rail} aria-label={t.play.menu}>
          <img src={logo} alt="" />
          <div>
            <i aria-hidden="true" />
            {bar}
          </div>
        </nav>
        <div key={screen} className={styles.view}>
          {pages[screen]()}
        </div>
        {menu && (
          <div id={menuId} className={styles.menu} role="menu">
            <button type="button" role="menuitem" onClick={() => setSpeed((speed + 1) % SPEEDS.length)}>
              <Icon name="speed" size={20} />
              {t.play.speed}
              <b>{SPEEDS[speed]}×</b>
            </button>
            <button type="button" role="menuitem" onClick={() => go("sound")}>
              <Icon name="equalizer" size={20} />
              {t.sound.title}
            </button>
            <button type="button" role="menuitem" disabled={saved === "now"} onClick={() => setSaved(saved === "yes" ? "no" : "now")}>
              <Icon name={saved === "yes" ? "downloaded" : "download"} size={20} />
              {t.play.saved[saved]}
              {saved === "now" ? <i className={styles.running} /> : null}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setNote(t.play.added);
                setMenu(false);
              }}
            >
              <Icon name="playlist-add" size={20} />
              {t.play.add}
            </button>
            <button type="button" role="menuitem" onClick={onOpen}>
              <Icon name="external" size={20} />
              {t.open}
            </button>
          </div>
        )}
        <div className={styles.player} style={{ "--part": part } as CSSProperties}>
          <span className={styles.art}>
            <Cover />
          </span>
          <span className={styles.names}>
            <b>{song.title}</b>
            <small>{song.artist}</small>
          </span>
          <span className={styles.love} key={burst}>
            {heart(OWN)}
            {burst > 0 && !calm() ? (
              <span className={styles.petals} aria-hidden="true">
                {Array.from({ length: 9 }, (_, index) => (
                  <i key={index} style={{ "--way": `${index * 40}deg` } as CSSProperties} />
                ))}
              </span>
            ) : null}
          </span>
          <button
            type="button"
            className={styles.toggle}
            aria-label={song.playing ? t.demo.pause : t.demo.play}
            aria-busy={song.loading}
            onClick={() => void toggleSong()}
          >
            <Icon name={song.playing ? "pause" : "play"} size={20} />
          </button>
          <button
            ref={more}
            type="button"
            className={styles.more}
            aria-label={t.play.more}
            aria-haspopup="menu"
            aria-expanded={menu}
            aria-controls={menu ? menuId : undefined}
            onClick={() => setMenu(!menu)}
          >
            <Icon name="more" size={20} />
          </button>
        </div>
        <div className={styles.note} role="status" data-shown={note !== "" || undefined}>
          {note}
        </div>
      </div>
    </div>
  );
}
