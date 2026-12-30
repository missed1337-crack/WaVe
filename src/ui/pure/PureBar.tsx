import { useEffect, useRef, useState, type JSX, type RefObject } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Icon } from "../icons/Icon";
import { goBack, isTabRoute } from "../phone/back";
import { useTranslation } from "../ports/i18n";
import { useModalStore } from "../ports/navigation";
import { useSizes } from "../sizes/sizes";
import styles from "./PureBar.module.css";

/** The finger has to go this far before the bars take it for a wish. */
const DOWN_PX = 28;
const UP_PX = 14;
/** A page that is just opened puts itself where it was left; that is not the finger. */
const SETTLE_MS = 500;

const bars = (small: boolean) => {
  if (small) document.documentElement.dataset.bars = "small";
  else delete document.documentElement.dataset.bars;
};
export const barsSmall = (): boolean => document.documentElement.dataset.bars === "small";
export const showBars = (): void => bars(false);

/** The bar of the phone: the large title of the page moves into it, and the tabs step aside while one reads on. */
export function PureBar({ scroller }: { scroller: RefObject<HTMLElement | null> }): JSX.Element {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const openSettings = useModalStore((state) => state.openSettings);
  const shaped = useSizes((state) => Boolean(state.sizes.menu ?? state.sizes.player) || state.editing);
  const bar = useRef<HTMLElement>(null);
  const [over, setOver] = useState(false);
  const [title, setTitle] = useState("");

  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const opened = performance.now();
    let last = box.scrollTop;
    let turned = last;
    let frame = 0;
    const look = () => {
      frame = 0;
      const top = Math.max(0, Math.min(box.scrollTop, box.scrollHeight - box.clientHeight));
      const heading = box.querySelector<HTMLElement>("[data-page] h1");
      const edge = bar.current?.getBoundingClientRect().bottom ?? 0;
      setOver(top > 6);
      setTitle(heading && !box.querySelector("[data-slim-bar]") && heading.getBoundingClientRect().bottom < edge - 4 ? (heading.textContent ?? "") : "");
      if ((top - last) * (last - turned) < 0) turned = last;
      last = top;
      if (shaped || top < 60 || turned - top > UP_PX) bars(false);
      else if (top - turned > DOWN_PX && performance.now() - opened > SETTLE_MS) bars(true);
    };
    const soon = () => {
      frame ||= requestAnimationFrame(look);
    };
    bars(false);
    look();
    box.addEventListener("scroll", soon, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      box.removeEventListener("scroll", soon);
      bars(false);
    };
  }, [pathname, scroller, shaped]);

  return (
    <header ref={bar} className={styles.bar} data-over={over ? "" : undefined}>
      {isTabRoute(pathname) ? (
        <span />
      ) : (
        <button type="button" className={styles.round} data-lens="" aria-label={t("ui.nav.back")} onClick={() => goBack(navigate, pathname)}>
          <Icon name="back" size={20} />
        </button>
      )}
      <span className={styles.title} data-shown={title ? "" : undefined} aria-hidden="true">
        {title}
      </span>
      <button type="button" className={styles.round} data-lens="" aria-label={t("ui.nav.settings")} onClick={openSettings}>
        <Icon name="settings" size={20} />
      </button>
    </header>
  );
}
