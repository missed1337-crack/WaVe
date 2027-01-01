import "@/ui/fonts.css";
import { useEffect, useRef, useState, type CSSProperties, type JSX, type ReactNode } from "react";
import { Icon } from "@/ui/icons/Icon";
import { Breakable } from "@/ui/free/Breakable";
import { CONTACT } from "@/ui/free/freeState";
import { agreementIn } from "@/ui/legal/agreement";
import { AgreementText } from "@/ui/legal/AgreementText";
import logo from "@/wave.png";
import { calm, Figure, narrow } from "./Figure";
import { Demo } from "./Demo";
import { Equalizer } from "./Equalizer";
import { Figures, Import, Karaoke } from "./Scenes";
import { livePart, openThrough, toggleSong, useSong } from "./song";
import { Stage } from "./Stage";
import { russian, texts, type Texts } from "./texts";
import styles from "./welcome.module.css";

declare const __APP_VERSION__: string;

const CODE = "https://github.com/missed1337-crack/WaVe";
const FILES = `${CODE}/releases/latest/download/WaVe-${__APP_VERSION__}`;
/** 2.2.0 is spoken of as 2.2. */
const RELEASE = __APP_VERSION__.replace(/\.0$/, "");
const COLOURS = ["#c9cdd8", "#1d7dff", "#ff1f3d", "#7dff2a", "#ffb02e", "#9a4dff"];
const USUAL = { corners: 32, size: 50, colour: COLOURS[1] };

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

/** The player's side of the song, once there is one. */
function LivePart(): JSX.Element | null {
  const { step } = useSong();
  const Part = step === "live" ? livePart() : null;
  return Part && <Part />;
}

function HearButton({ t }: { t: Texts }): JSX.Element {
  const { playing, loading } = useSong();
  return (
    <button type="button" className={styles.soft} aria-busy={loading} onClick={() => void toggleSong()}>
      <Icon name={playing ? "pause" : "play"} size={20} />
      {playing ? t.demo.pause : loading ? t.demo.starting : t.sound.hear}
    </button>
  );
}

/** The words light up as the page is read. */
function Lit({ text }: { text: string }): JSX.Element {
  const words = text.split(" ");
  return (
    <p className={styles.lit} data-rise="" style={{ "--words": words.length } as CSSProperties}>
      {words.map((word, index) => (
        <span key={index} style={{ "--index": index } as CSSProperties}>
          {word}{" "}
        </span>
      ))}
    </p>
  );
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
          <input
            type="range"
            min={0}
            max={48}
            value={look.corners}
            style={{ "--part": look.corners / 48 } as CSSProperties}
            onChange={(event) => setLook({ ...look, corners: Number(event.target.value) })}
          />
        </label>
        <label>
          {t.editor.size}
          <input
            type="range"
            min={0}
            max={100}
            value={look.size}
            style={{ "--part": look.size / 100 } as CSSProperties}
            onChange={(event) => setLook({ ...look, size: Number(event.target.value) })}
          />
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

/** The agreement over the start page, to be read before the player is opened. */
function Terms({ open, close, onClose }: { open: boolean; close: string; onClose(): void }): JSX.Element {
  const ref = useRef<HTMLDialogElement>(null);
  const locale = russian() ? "ru" : "en";
  useEffect(() => {
    if (!open) return ref.current?.close();
    ref.current?.showModal();
    // the focus goes to the button at the end, and the text with it
    ref.current?.scrollTo(0, 0);
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={styles.terms}
      aria-label={agreementIn(locale).title}
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <div>
        <h2>{agreementIn(locale).title}</h2>
        <AgreementText locale={locale} />
        <button type="button" className={styles.open} onClick={onClose}>
          {close}
        </button>
      </div>
    </dialog>
  );
}

const PARTS = ["player", "try", "features", "free", "questions"] as const;
const PHOTOS = ["phone-skull", "phone-look", "phone", "phone-import", "phone-figure"];
/** Where on the screen a rising part starts to stand up, and over how much of the screen it does. */
const RISE_FROM = 1;
const RISE_OVER = 0.72;

export function Welcome({ onEnter, onOpen }: { onEnter(): Promise<void>; onOpen(): void }): JSX.Element {
  const t = texts();
  const page = useRef<HTMLDivElement>(null);
  const [broken, setBroken] = useState(false);
  const [terms, setTerms] = useState(false);
  const go = (part: string) => page.current?.querySelector(`#welcome-${part}`)?.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "start" });

  useEffect(() => openThrough(onEnter), [onEnter]);

  useEffect(() => {
    const scroller = page.current;
    if (!scroller) return;
    scroller.focus({ preventScroll: true });
    if (calm()) return;
    let handle = 0;
    const rising = [...scroller.querySelectorAll<HTMLElement>("[data-rise]")];
    const write = () => {
      handle = 0;
      const screen = scroller.clientHeight;
      scroller.style.setProperty("--gone", Math.min(1, scroller.scrollTop / screen).toFixed(4));
      const tops = rising.map((part) => part.getBoundingClientRect().top);
      rising.forEach((part, index) => {
        const risen = (screen * RISE_FROM - tops[index]) / (screen * RISE_OVER);
        part.style.setProperty("--rise", Math.max(0, Math.min(1, risen)).toFixed(4));
      });
    };
    write();
    const moved = () => {
      handle ||= requestAnimationFrame(write);
    };
    scroller.addEventListener("scroll", moved, { passive: true });
    addEventListener("resize", moved);
    return () => {
      cancelAnimationFrame(handle);
      scroller.removeEventListener("scroll", moved);
      removeEventListener("resize", moved);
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
          <small>{RELEASE}</small>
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
        <LivePart />
        <section className={styles.hero}>
          <Figure scene="hands" cell={narrow().matches ? 3 : 5} className={styles.hands} />
          <h1>
            {t.title.map((line, row) => (
              <span key={line}>
                {line.split(" ").map((word, index) => (
                  <span key={word} style={{ "--index": row * 2 + index } as CSSProperties}>
                    {word}{" "}
                  </span>
                ))}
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

        <section className={styles.first} data-rise="">
          <picture>
            <source media="(width <= 900px)" srcSet="/shots/phone.webp" width={780} height={1688} />
            <img className={styles.window} src="/shots/home.webp" alt={t.wave.shot} width={1360} height={860} draggable={false} />
          </picture>
        </section>

        <Reveal className={styles.about}>
          <h2>{t.wave.title}</h2>
          <Lit text={t.wave.text} />
        </Reveal>

        <Reveal id="welcome-player" className={styles.listen}>
          <h2>{t.demo.title}</h2>
          <Stage t={t} onOpen={onOpen} />
        </Reveal>

        <Reveal id="welcome-try">
          <div className={styles.words}>
            <h2>{t.play.title}</h2>
            <p>{t.play.text}</p>
          </div>
          <Demo t={t} onOpen={onOpen} />
        </Reveal>

        <Reveal id="welcome-features">
          <div className={styles.words}>
            <h2>{t.figures.title}</h2>
            <p>{t.figures.text}</p>
          </div>
          <Figures t={t} />
        </Reveal>

        <Reveal className={styles.split}>
          <div className={styles.words}>
            <h2>{t.sound.title}</h2>
            <p>{t.sound.text}</p>
            <HearButton t={t} />
          </div>
          <Equalizer t={t} />
        </Reveal>

        <Reveal className={styles.sing}>
          <Karaoke t={t} />
          <div className={styles.words}>
            <h2>{t.karaoke.title}</h2>
            <p>{t.karaoke.text}</p>
          </div>
        </Reveal>

        <Reveal className={`${styles.split} ${styles.turned}`}>
          <div className={styles.words}>
            <h2>{t.move.title}</h2>
            <p>{t.move.text}</p>
          </div>
          <Import t={t} />
        </Reveal>

        <Reveal className={styles.photos}>
          <div className={styles.words}>
            <h2>{t.photos.title}</h2>
            <p>{t.photos.text}</p>
          </div>
          <ul data-rise="" tabIndex={0} aria-label={t.photos.title}>
            {PHOTOS.map((name, index) => (
              <li key={name} style={{ "--index": index } as CSSProperties}>
                <img src={`/shots/${name}.webp`} alt={t.photos.names[index]} width={780} height={1688} loading="lazy" draggable={false} />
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
            <p className={styles.release}>
              {t.devices.release} {RELEASE}
            </p>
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

        <Reveal id="welcome-free">
          <div className={styles.words}>
            <h2>{t.free.title}</h2>
            <p>{t.free.text}</p>
          </div>
          <Breakable
            broken={broken}
            label={t.free.subscription}
            hint={t.free.hint}
            free={t.free.button}
            className={styles.subscription}
            onBroken={() => setBroken(true)}
            onFree={onOpen}
          />
          <p className={styles.risk}>{t.free.risk}</p>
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
          <Figure scene="petals" />
          <h2>{t.end}</h2>
          {openButton}
        </Reveal>
      </main>

      <footer className={styles.foot}>
        <span>WaVe {RELEASE}</span>
        <a href={CODE} target="_blank" rel="noreferrer">
          {t.footer.source}
        </a>
        <a href={`${CODE}/blob/main/NOTICE`} target="_blank" rel="noreferrer">
          {t.footer.licence}
        </a>
        <button type="button" onClick={() => setTerms(true)}>
          {t.footer.agreement}
        </button>
        <a href={`${CODE}/blob/main/CHANGELOG.md`} target="_blank" rel="noreferrer">
          {t.footer.news}
        </a>
        <a href={CONTACT} target="_blank" rel="noreferrer">
          {t.footer.author}
        </a>
      </footer>
      <Terms open={terms} close={t.free.close} onClose={() => setTerms(false)} />
    </div>
  );
}
