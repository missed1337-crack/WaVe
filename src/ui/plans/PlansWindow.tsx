import { useEffect, useId, useRef, useState, type JSX, type PointerEvent } from "react";
import { allows, useTier } from "../beta/betaStore";
import { IconButton } from "../components/IconButton";
import { ModalPanel } from "../components/ModalPanel";
import { Sheet } from "../components/Sheet";
import { Toggle } from "../components/Toggle";
import { reducedEffectsNow } from "../effects";
import { Icon } from "../icons/Icon";
import { useTranslation } from "../ports/i18n";
import { useSync } from "../ports/sync";
import { openExternal } from "../ports/system";
import { CONTACT, PRICE, usePlans, YEAR_MONTHS } from "./plansState";
import styles from "./plans.module.css";

const CARDS = [
  { id: "free", lines: 5 },
  { id: "plus", lines: 4 },
  { id: "pro", lines: 4 },
] as const;
const COUNT_MS = 520;

/** The price runs to its new number instead of jumping. */
function Count({ value }: { value: number }): JSX.Element {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  useEffect(() => {
    const from = shown.current;
    const write = (now: number) => {
      shown.current = now;
      if (ref.current) ref.current.textContent = Math.round(now).toLocaleString("ru");
    };
    if (from === value || reducedEffectsNow()) return write(value);
    const start = performance.now();
    let handle = requestAnimationFrame(function step(at) {
      const part = Math.min(1, (at - start) / COUNT_MS);
      write(from + (value - from) * (1 - (1 - part) ** 3));
      if (part < 1) handle = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(handle);
  }, [value]);
  return <span ref={ref}>{Math.round(shown.current).toLocaleString("ru")}</span>;
}

export function PlansWindow(): JSX.Element {
  const open = usePlans((state) => state.open);
  const titleId = useId();
  const close = () => usePlans.setState({ open: false });
  return (
    <ModalPanel open={open} onClose={close} labelledBy={titleId} classes={styles}>
      <Content titleId={titleId} onClose={close} />
    </ModalPanel>
  );
}

function Content({ titleId, onClose }: { titleId: string; onClose(): void }): JSX.Element {
  const { t, locale } = useTranslation();
  const account = useSync()?.account ?? null;
  const tier = useTier();
  const [year, setYear] = useState(false);
  const [asked, setAsked] = useState<"plus" | "pro" | null>(null);
  const [shown, setShown] = useState<"plus" | "pro">("plus");
  const current = tier ?? "free";

  const light = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--at-x", `${event.clientX - box.left}px`);
    event.currentTarget.style.setProperty("--at-y", `${event.clientY - box.top}px`);
  };
  const line = (id: (typeof CARDS)[number]["id"]) => {
    if (id !== current) return t(`ui.plans.${id}.line`);
    if (id === "free") return t("ui.plans.free.line");
    const until = account?.planUntil;
    return until ? t("ui.plans.until", { when: new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" }).format(until) }) : t("ui.plans.forever");
  };

  return (
    <>
      <span className={styles.beam} aria-hidden="true">
        <i />
        <i />
      </span>
      <IconButton icon="close" label={t("common.close")} className={styles.close} onClick={onClose} />
      <div className={styles.scroll}>
        <h2 id={titleId} className={styles.word} data-sheet-grip="">
          <span>{t("ui.plans.title")}</span>
          <em>WaVe</em>
        </h2>
        <div className={styles.cards}>
          {CARDS.map(({ id, lines }, index) => {
            const mine = id === current;
            const included = !mine && (id === "free" || allows(tier, id));
            return (
              <section key={id} className={styles.card} data-plan={id} data-mine={mine ? "" : undefined} style={{ animationDelay: `${120 + index * 90}ms` }} onPointerMove={light}>
                <h3>{t(`ui.plans.${id}.name`)}</h3>
                <p className={styles.price}>
                  {id === "free" ? (
                    t("ui.plans.free.price")
                  ) : (
                    <>
                      <Count value={PRICE[id] * (year ? YEAR_MONTHS : 1)} /> ₽<small>{t(year ? "ui.plans.a_year" : "ui.plans.a_month")}</small>
                    </>
                  )}
                </p>
                <p className={styles.line}>{line(id)}</p>
                <ul>
                  {Array.from({ length: lines }, (_, at) => (
                    <li key={at} style={{ animationDelay: `${320 + index * 90 + at * 60}ms` }}>
                      <i>
                        <Icon name="check" size={16} />
                      </i>
                      {t(`ui.plans.${id}.has_${at + 1}`)}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  className={styles.choose}
                  disabled={mine || included}
                  onClick={() => {
                    if (id === "free") return;
                    setShown(id);
                    setAsked(id);
                  }}
                >
                  {t(mine ? "ui.plans.yours" : included ? "ui.plans.included" : "ui.plans.choose")}
                </button>
              </section>
            );
          })}
        </div>
        <div className={styles.foot}>
          <Toggle checked={year} label={t("ui.plans.yearly")} onChange={setYear} />
          <span>{t("ui.plans.note")}</span>
        </div>
      </div>
      <Sheet
        open={asked !== null}
        onClose={() => setAsked(null)}
        title={t("ui.plans.ask_title", { plan: t(`ui.plans.${shown}.name`) })}
        actions={[
          { label: t("common.cancel"), onClick: () => setAsked(null) },
          {
            label: t("ui.plans.ask_open"),
            primary: true,
            onClick: () => {
              openExternal(CONTACT);
              setAsked(null);
            },
          },
        ]}
      >
        {t(account ? "ui.plans.ask_text" : "ui.plans.ask_text_guest", { user: account?.user ?? "" })}
      </Sheet>
    </>
  );
}
