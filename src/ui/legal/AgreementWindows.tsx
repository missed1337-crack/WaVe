import { useEffect, useId, useRef, useState, type JSX } from "react";
import { createPortal } from "react-dom";
import { Button } from "../components/Button";
import { IconButton } from "../components/IconButton";
import { ModalPanel } from "../components/ModalPanel";
import { useTranslation } from "../ports/i18n";
import { phone } from "../ports/platform";
import { WindowButtons } from "../shell/WindowButtons";
import { agreementIn } from "./agreement";
import { AgreementText } from "./AgreementText";
import { acceptAgreement, useAgreement } from "./agreementStore";
import { paperIn, type Paper } from "./papers";
import styles from "./legal.module.css";

const nothing = (): void => undefined;

/** Asks for the agreement before the first use and after every new edition; opened from the settings, it is only read. */
export function AgreementWindows(): JSX.Element {
  const accepted = useAgreement((state) => state.accepted);
  const reading = useAgreement((state) => state.reading);
  const close = () => useAgreement.setState({ reading: null });
  const askId = useId();
  const readId = useId();
  useEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute("data-agreement", !accepted);
    return () => root.removeAttribute("data-agreement");
  }, [accepted]);
  return (
    <>
      <ModalPanel open={!accepted} onClose={nothing} dismissible={false} labelledBy={askId} classes={styles}>
        <Ask titleId={askId} />
      </ModalPanel>
      {accepted || phone
        ? null
        : createPortal(
            <div className={styles.bar} data-window-drag="">
              <WindowButtons tray />
            </div>,
            document.body,
          )}
      <ModalPanel open={accepted && reading !== null} onClose={close} labelledBy={readId} classes={styles}>
        <Read titleId={readId} paper={reading ?? "agreement"} onClose={close} />
      </ModalPanel>
    </>
  );
}

function Ask({ titleId }: { titleId: string }): JSX.Element {
  const { t, locale } = useTranslation();
  const { title, short } = agreementIn(locale);
  const [whole, setWhole] = useState(false);
  const [refused, setRefused] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // the sign-in page opens behind this window a moment later and would take the keyboard
    const keep = ({ target }: FocusEvent) => {
      const panel = box.current?.parentElement;
      if (panel && target instanceof Element && !panel.contains(target) && !target.closest("[data-window-controls]")) panel.focus({ preventScroll: true });
    };
    document.addEventListener("focusin", keep);
    return () => document.removeEventListener("focusin", keep);
  }, []);
  return (
    <div ref={box} className={styles.ask} data-agreement-ask="">
      <h2 id={titleId} className={styles.title}>
        {title}
      </h2>
      <div className={styles.scroll} tabIndex={-1}>
        {whole ? (
          <AgreementText locale={locale} />
        ) : (
          <ul className={styles.short}>
            {short.map((line, index) => (
              <li key={line} style={{ animationDelay: `${140 + index * 80}ms` }}>
                {line}
              </li>
            ))}
          </ul>
        )}
      </div>
      {refused ? (
        <p className={styles.refused} role="status">
          {t("ui.agreement.refused")}
        </p>
      ) : null}
      <div className={styles.actions}>
        {whole ? null : (
          <Button variant="text" className={styles.more} onClick={() => setWhole(true)}>
            {t("ui.agreement.read")}
          </Button>
        )}
        <Button onClick={() => setRefused(true)}>{t("ui.agreement.refuse")}</Button>
        <Button variant="primary" autoFocus onClick={acceptAgreement}>
          {t("ui.agreement.accept")}
        </Button>
      </div>
    </div>
  );
}

function Read({ titleId, paper, onClose }: { titleId: string; paper: Paper; onClose(): void }): JSX.Element {
  const { t, locale } = useTranslation();
  const terms = paperIn(paper, locale);
  return (
    <div className={styles.ask}>
      <header className={styles.head} data-sheet-grip="">
        <h2 id={titleId} className={styles.title}>
          {terms.title}
        </h2>
        <IconButton icon="close" label={t("common.close")} onClick={onClose} />
      </header>
      <div className={styles.scroll} tabIndex={0}>
        <AgreementText locale={locale} terms={terms} />
      </div>
    </div>
  );
}
