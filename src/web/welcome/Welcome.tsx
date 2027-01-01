import "@/ui/fonts.css";
import { useEffect, useRef, useState, type CSSProperties, type JSX, type ReactNode } from "react";
import { Icon } from "@/ui/icons/Icon";
import { Breakable } from "@/ui/free/Breakable";
import { RELEASE_NAME } from "@/data/platform/version";
import { COMPLAINTS, CONTACT } from "@/ui/free/freeState";
import { AgreementText } from "@/ui/legal/AgreementText";
import { PAPERS, paperIn, type Paper } from "@/ui/legal/papers";
import type { Shape } from "@/ui/swarm/swarmStore";
import logo from "@/wave.png";
import { Field, Place } from "./Field";
import { calm } from "./motion";
import { Equalizer, Figures, Import, Karaoke } from "./Parts";
import { russian, texts } from "./texts";
import styles from "./welcome.module.css";

declare const __APP_VERSION__: string;

const CODE = "https://github.com/missed1337-crack/WaVe";
const FILES = `${CODE}/releases/latest/download/WaVe-${__APP_VERSION__}`;

const HANDS: Shape = { kind: "scene", scene: "hands" };
const SEA: Shape = { kind: "scene", scene: "sea" };
const NAME: Shape = { kind: "words", text: "WaVe" };
const SKY = [0.36, 0.56, 1];

/** Comes in once it is reached; without motion it is simply there. */
function Part({ children, className, id }: { children: ReactNode; className?: string; id?: string }): JSX.Element {
  const ref = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState(calm);
  useEffect(() => {
    const part = ref.current;
    if (seen || !part) return;
    const watcher = new IntersectionObserver(([entry]) => entry.isIntersecting && setSeen(true), { rootMargin: "0px 0px -14% 0px" });
    watcher.observe(part);
    return () => watcher.disconnect();
  }, [seen]);
  return (
    <section ref={ref} id={id} className={className ? `${styles.part} ${className}` : styles.part} data-seen={seen || undefined}>
      {children}
    </section>
  );
}

/** Each paper has an address of its own, so that it can be sent: the site with #privacy at its end opens that text. */
const paperAt = (hash: string): Paper | null => PAPERS.find((paper) => hash === `#${paper}`) ?? null;

/** One of the papers over the start page, to be read before the player is opened. */
function Terms({ paper, close, onClose }: { paper: Paper | null; close: string; onClose(): void }): JSX.Element {
  const ref = useRef<HTMLDialogElement>(null);
  const locale = russian() ? "ru" : "en";
  const terms = paperIn(paper ?? "agreement", locale);
  useEffect(() => {
    if (!paper) return ref.current?.close();
    ref.current?.showModal();
    // the focus goes to the button at the end, and the text with it
    ref.current?.scrollTo(0, 0);
  }, [paper]);
  return (
    <dialog
      ref={ref}
      className={styles.terms}
      aria-label={terms.title}
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <div>
        <h2>{terms.title}</h2>
        <AgreementText locale={locale} terms={terms} />
        <button type="button" className={styles.open} onClick={onClose}>
          {close}
        </button>
      </div>
    </dialog>
  );
}

const PARTS = ["features", "download", "questions", "rights"] as const;
const PHOTOS = ["phone", "phone-skull", "phone-search", "phone-theme"];

export function Welcome({ onOpen }: { onOpen(): void }): JSX.Element {
  const t = texts();
  const page = useRef<HTMLDivElement>(null);
  const [broken, setBroken] = useState(false);
  const [paper, setPaper] = useState(() => paperAt(location.hash));
  const read = (next: Paper | null) => {
    setPaper(next);
    history.replaceState(history.state, "", next ? `#${next}` : location.pathname + location.search);
  };
  const go = (part: string) => page.current?.querySelector(`#welcome-${part}`)?.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "start" });

  useEffect(() => page.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    const follow = () => setPaper(paperAt(location.hash));
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);

  const openButton = (
    <button type="button" className={styles.open} onClick={onOpen}>
      {t.open}
    </button>
  );
  return (
    <>
      <Field />
      <div ref={page} className={styles.page} tabIndex={-1} lang={russian() ? "ru" : "en"}>
        <header className={styles.nav}>
          <span className={styles.brand}>
            <img src={logo} alt="" width={30} height={30} />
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
            <Place className={styles.hands} shape={HANDS} />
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
              <small>{t.account}</small>
            </div>
          </section>

          <Part className={styles.screens}>
            <h2>{t.screens.title}</h2>
            <p>{t.screens.text}</p>
            <div className={styles.shots}>
              <img className={styles.window} src="/shots/home.webp" alt={t.screens.shot} width={2040} height={1290} draggable={false} />
              <ul tabIndex={0} aria-label={t.screens.phones}>
                {PHOTOS.map((name, index) => (
                  <li key={name} style={{ "--index": index } as CSSProperties}>
                    <img src={`/shots/${name}.webp`} alt={t.screens.names[index]} width={780} height={1688} loading="lazy" draggable={false} />
                  </li>
                ))}
              </ul>
            </div>
          </Part>

          <Part id="welcome-features" className={styles.sea}>
            <Place className={styles.water} shape={SEA} tint={SKY} />
            <h2>{t.wave.title}</h2>
            <p>{t.wave.text}</p>
          </Part>

          <Part>
            <Figures t={t} />
          </Part>

          <Part>
            <Equalizer t={t} />
          </Part>

          <Part className={styles.sing}>
            <Karaoke t={t} />
            <div>
              <h2>{t.karaoke.title}</h2>
              <p>{t.karaoke.text}</p>
            </div>
          </Part>

          <Part>
            <Import t={t} />
          </Part>

          <Part>
            <dl className={styles.more}>
              {t.more.map(([name, text]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{text}</dd>
                </div>
              ))}
            </dl>
          </Part>

          <Part id="welcome-download" className={styles.devices}>
            <h2>{t.devices.title}</h2>
            <p>
              {t.devices.text} {t.devices.release} {RELEASE_NAME}.
            </p>
            <ul>
              <li>
                <a href={`${FILES}.exe`}>
                  <b>Windows</b>
                  <span>{t.devices.windows}</span>
                  <Icon name="download" size={24} />
                </a>
              </li>
              <li>
                <a href={`${FILES}-Android-universal.apk`}>
                  <b>Android</b>
                  <span>{t.devices.android}</span>
                  <Icon name="download" size={24} />
                </a>
              </li>
              <li>
                <div>
                  <b>iPhone</b>
                  <span>{t.devices.iphone}</span>
                </div>
              </li>
            </ul>
          </Part>

          <Part className={styles.free}>
            <h2>{t.free.title}</h2>
            <p>{t.free.text}</p>
            <Breakable
              broken={broken}
              label={t.free.subscription}
              hint={t.free.hint}
              free={t.free.button}
              className={styles.subscription}
              onBroken={() => setBroken(true)}
              onFree={onOpen}
            />
          </Part>

          <Part id="welcome-questions" className={styles.questions}>
            <h2>{t.questions.title}</h2>
            <div>
              {t.questions.list.map(([question, answer]) => (
                <details key={question} name="question">
                  <summary>
                    {question}
                    <Icon name="add" size={24} />
                  </summary>
                  <p>{answer}</p>
                </details>
              ))}
            </div>
          </Part>

          <Part id="welcome-rights" className={styles.rights}>
            <h2>{t.rights.title}</h2>
            <p>{t.rights.text}</p>
            <a href={`mailto:${COMPLAINTS}`}>{COMPLAINTS}</a>
            <small>{t.rights.risk}</small>
            <nav aria-label={t.rights.papers}>
              {(["legal", "privacy", "agreement"] as const).map((name) => (
                <button key={name} type="button" className={styles.soft} onClick={() => read(name)}>
                  {t.footer[name]}
                </button>
              ))}
            </nav>
          </Part>

          <section className={styles.end}>
            <Place className={styles.name} shape={NAME} />
            {openButton}
          </section>
        </main>

        <footer className={styles.foot}>
          <span>WaVe {RELEASE_NAME}</span>
          <a href={CODE} target="_blank" rel="noreferrer">
            {t.footer.source}
          </a>
          <a href={`${CODE}/blob/main/NOTICE`} target="_blank" rel="noreferrer">
            {t.footer.licence}
          </a>
          {PAPERS.map((name) => (
            <button key={name} type="button" onClick={() => read(name)}>
              {t.footer[name]}
            </button>
          ))}
          <a href={`${CODE}/blob/main/CHANGELOG.md`} target="_blank" rel="noreferrer">
            {t.footer.news}
          </a>
          <a href={CONTACT} target="_blank" rel="noreferrer">
            {t.footer.author}
          </a>
        </footer>
      </div>
      <Terms paper={paper} close={t.close} onClose={() => read(null)} />
    </>
  );
}
