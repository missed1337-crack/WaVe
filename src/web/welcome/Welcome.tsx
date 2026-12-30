import "@/ui/fonts.css";
import { useEffect, useRef, useState, type ComponentType, type CSSProperties, type JSX, type ReactNode } from "react";
import { SCENE_IDS } from "@/ui/beta/sceneShader";
import { Icon } from "@/ui/icons/Icon";
import { CONTACT, PRICE } from "@/ui/plans/plansState";
import logo from "@/wave.png";
import { playerStarted } from "../started";
import { calm, Figure } from "./Figure";
import type { LiveStage } from "./live";
import { Stage, WAITING } from "./Stage";
import { russian, texts, type Texts } from "./texts";
import styles from "./welcome.module.css";

declare const __APP_VERSION__: string;

const CODE = "https://github.com/missed1337-crack/WaVe";
const FILES = `${CODE}/releases/latest/download/WaVe-${__APP_VERSION__}`;
const COLOURS = ["#c9cdd8", "#1d7dff", "#ff1f3d", "#7dff2a", "#ffb02e", "#9a4dff"];
const USUAL = { corners: 32, size: 50, colour: COLOURS[1] };

type Live = ComponentType<Parameters<typeof LiveStage>[0]>;

/** Comes in once it is reached; without motion it is simply there. */
function Reveal({ children, className, id }: { children: ReactNode; className?: string; id?: string }): JSX.Element {
  const ref = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState(calm);
  useEffect(() => {
    const part = ref.current;
    if (seen || !part) return;
    const watcher = new IntersectionObserver(([entry]) => entry.isIntersecting && setSeen(true), { rootMargin: "0px 0px -12% 0px" });
    watcher.observe(part);
    return () => watcher.disconnect();
  }, [seen]);
  return (
    <section ref={ref} id={id} className={className ? `${styles.part} ${className}` : styles.part} data-seen={seen || undefined}>
      {children}
    </section>
  );
}

function Player({ t, onEnter, onOpen }: { t: Texts; onEnter(): Promise<void>; onOpen(): void }): JSX.Element {
  const [step, setStep] = useState<"waiting" | "starting" | "failed">("waiting");
  const [live, setLive] = useState<{ Stage: Live } | null>(null);
  const start = async () => {
    if (step === "starting") return;
    setStep("starting");
    try {
      const [{ LiveStage: Loaded, findSong, playSong }] = await Promise.all([import("./live"), onEnter()]);
      const [song] = await Promise.all([findSong(), playerStarted]);
      playSong(song);
      setLive({ Stage: Loaded });
    } catch {
      setStep("failed");
    }
  };
  if (live) return <live.Stage t={t} onOpen={onOpen} />;
  const note = step === "starting" ? t.demo.starting : step === "failed" ? t.demo.failed : "";
  return <Stage view={WAITING} t={t} busy={step === "starting"} note={note} onPlay={() => void start()} onSeek={() => undefined} onOpen={null} />;
}

function Editor({ t }: { t: Texts }): JSX.Element {
  const [look, setLook] = useState(USUAL);
  const changed = look.corners !== USUAL.corners || look.size !== USUAL.size || look.colour !== USUAL.colour;
  const style = { "--corners": `${look.corners}px`, "--size": 0.82 + look.size / 280, "--tint": look.colour } as CSSProperties;
  return (
    <div className={styles.editor} style={style}>
      <div className={styles.desk}>
        <div className={styles.capsule}>
          <img className={styles.art} src={logo} alt="" />
          <div>
            <b>{t.editor.song}</b>
            <span>{t.editor.artist}</span>
          </div>
          <Icon name="previous" size={20} />
          <i>
            <Icon name="play" size={20} />
          </i>
          <Icon name="next" size={20} />
        </div>
      </div>
      <div className={styles.knobs}>
        <label>
          {t.editor.corners}
          <input type="range" min={0} max={48} value={look.corners} onChange={(event) => setLook({ ...look, corners: Number(event.target.value) })} />
        </label>
        <label>
          {t.editor.size}
          <input type="range" min={0} max={100} value={look.size} onChange={(event) => setLook({ ...look, size: Number(event.target.value) })} />
        </label>
        <div role="radiogroup" aria-label={t.editor.colour}>
          <span aria-hidden="true">{t.editor.colour}</span>
          {COLOURS.map((colour) => (
            <button
              key={colour}
              type="button"
              role="radio"
              aria-checked={look.colour === colour}
              aria-label={colour}
              style={{ background: colour }}
              onClick={() => setLook({ ...look, colour })}
            />
          ))}
        </div>
        <button type="button" className={styles.reset} disabled={!changed} onClick={() => setLook(USUAL)}>
          {t.editor.reset}
        </button>
      </div>
    </div>
  );
}

const PARTS = ["player", "features", "plans", "questions"] as const;

export function Welcome({ onEnter, onOpen }: { onEnter(): Promise<void>; onOpen(): void }): JSX.Element {
  const t = texts();
  const page = useRef<HTMLDivElement>(null);
  const go = (part: string) => page.current?.querySelector(`#welcome-${part}`)?.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "start" });

  useEffect(() => {
    const scroller = page.current;
    if (!scroller) return;
    scroller.focus({ preventScroll: true });
    if (calm()) return;
    let handle = 0;
    const write = () => {
      handle = 0;
      scroller.style.setProperty("--gone", String(Math.min(1, scroller.scrollTop / scroller.clientHeight)));
    };
    const moved = () => {
      handle ||= requestAnimationFrame(write);
    };
    scroller.addEventListener("scroll", moved, { passive: true });
    return () => {
      cancelAnimationFrame(handle);
      scroller.removeEventListener("scroll", moved);
    };
  }, []);

  const openButton = (
    <button type="button" className={styles.open} onClick={onOpen}>
      {t.open}
    </button>
  );
  return (
    <div ref={page} className={styles.page} tabIndex={-1} lang={russian() ? "ru" : "en"}>
      <header className={styles.nav}>
        <span className={styles.brand}>
          <img src={logo} alt="" width={28} height={28} />
          WaVe
        </span>
        <nav>
          {PARTS.map((part) => (
            <button key={part} type="button" onClick={() => go(part)}>
              {t.nav[part]}
            </button>
          ))}
        </nav>
        {openButton}
      </header>

      <main>
        <section className={styles.hero}>
          <Figure scene="hands" cell={5} className={styles.hands} />
          <h1>
            {t.title.map((line) => (
              <span key={line}>
                <span>{line}</span>
              </span>
            ))}
          </h1>
          <div className={styles.lead}>
            <p>{t.lead}</p>
            <div>
              {openButton}
              <button type="button" className={styles.soft} onClick={() => go("download")}>
                {t.download}
              </button>
            </div>
          </div>
        </section>

        <Reveal id="welcome-player" className={styles.listen}>
          <h2>{t.demo.title}</h2>
          <Player t={t} onEnter={onEnter} onOpen={onOpen} />
        </Reveal>

        <Reveal id="welcome-features" className={styles.wide}>
          <div className={styles.words}>
            <h2>{t.wave.title}</h2>
            <p>{t.wave.text}</p>
          </div>
          <img className={styles.window} src="/shots/home.webp" alt={t.wave.shot} width={1360} height={860} loading="lazy" draggable={false} />
        </Reveal>

        <Reveal>
          <div className={styles.words}>
            <h2>{t.figures.title}</h2>
            <p>{t.figures.text}</p>
          </div>
          <ul className={styles.figures}>
            {SCENE_IDS.map((id) => (
              <li key={id}>
                <Figure scene={id} cell={3} small />
                {t.figures.names[id]}
              </li>
            ))}
          </ul>
        </Reveal>

        <Reveal className={styles.split}>
          <div className={styles.words}>
            <h2>{t.editor.title}</h2>
            <p>{t.editor.text}</p>
          </div>
          <Editor t={t} />
        </Reveal>

        <Reveal>
          <h2>{t.more.title}</h2>
          <dl className={styles.more}>
            {t.more.items.map(([name, text]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </Reveal>

        <Reveal id="welcome-download" className={styles.devices}>
          <img className={styles.phone} src="/shots/phone.webp" alt={t.devices.shot} width={390} height={844} loading="lazy" draggable={false} />
          <div>
            <h2>{t.devices.title}</h2>
            <p>{t.devices.text}</p>
            <ul>
              <li>
                <a href={`${FILES}.exe`}>
                  <b>{t.devices.windows}</b>
                  <span>{t.devices.windows_text}</span>
                  <Icon name="download" size={20} />
                </a>
              </li>
              <li>
                <a href={`${FILES}-Android-universal.apk`}>
                  <b>{t.devices.android}</b>
                  <span>{t.devices.android_text}</span>
                  <Icon name="download" size={20} />
                </a>
              </li>
              <li>
                <b>{t.devices.iphone}</b>
                <span>{t.devices.iphone_text}</span>
              </li>
            </ul>
          </div>
        </Reveal>

        <Reveal id="welcome-plans">
          <div className={styles.words}>
            <h2>{t.plans.title}</h2>
            <p>{t.plans.text}</p>
          </div>
          <div className={styles.plans}>
            {t.plans.list.map((plan, index) => (
              <article key={plan.name}>
                <h3>{plan.name}</h3>
                <p className={styles.price}>
                  {[0, PRICE.plus, PRICE.pro][index]} <small>{t.plans.month}</small>
                </p>
                <p>{plan.line}</p>
                <ul>
                  {plan.has.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                {index === 0 ? (
                  openButton
                ) : (
                  <a className={styles.soft} href={CONTACT} target="_blank" rel="noreferrer">
                    {t.plans.ask}
                  </a>
                )}
              </article>
            ))}
          </div>
        </Reveal>

        <Reveal id="welcome-questions" className={styles.split}>
          <h2>{t.questions.title}</h2>
          <div className={styles.questions}>
            {t.questions.list.map(([question, answer]) => (
              <details key={question}>
                <summary>
                  {question}
                  <Icon name="add" size={20} />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </Reveal>

        <Reveal className={styles.end}>
          <Figure scene="petals" cell={5} />
          <h2>{t.end}</h2>
          {openButton}
        </Reveal>
      </main>

      <footer className={styles.foot}>
        <span>WaVe {__APP_VERSION__}</span>
        <a href={CODE} target="_blank" rel="noreferrer">
          {t.footer.source}
        </a>
        <a href={`${CODE}/blob/main/NOTICE`} target="_blank" rel="noreferrer">
          {t.footer.licence}
        </a>
        <a href={`${CODE}/blob/main/CHANGELOG.md`} target="_blank" rel="noreferrer">
          {t.footer.news}
        </a>
        <a href={CONTACT} target="_blank" rel="noreferrer">
          {t.footer.author}
        </a>
      </footer>
    </div>
  );
}
