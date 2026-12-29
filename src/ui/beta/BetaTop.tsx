import waveLogo from "@/wave.png";
import type { JSX, KeyboardEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AccountButton } from "../account/AccountButton";
import { LAYER_ATTRIBUTE } from "../components/layers";
import { Lens } from "../components/Lens";
import { useContextMenu } from "../components/Menu";
import { Tooltip } from "../components/Tooltip";
import { Icon } from "../icons/Icon";
import { useTranslation } from "../ports/i18n";
import { useModalStore } from "../ports/navigation";
import { unpinEverywhere } from "../screens/entity/entityActions";
import { PaletteField } from "../screens/palette/Palette";
import { useHistoryEnds } from "../shell/history";
import { isEntityRoute } from "../shell/navigate";
import { PinArt } from "../shell/PinArt";
import { useNav, type Section } from "../shell/useNav";
import { WindowButtons } from "../shell/WindowButtons";
import styles from "./BetaTop.module.css";

/** The beta's only menu on a computer: one glass pill in the middle of the top edge; the search takes its place while open. */
export function BetaTop(): JSX.Element {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { sections, pins, active, go } = useNav();
  const ends = useHistoryEnds();
  const pinMenu = useContextMenu();
  const { searchOpen, openSearch, settingsOpen, openSettings } = useModalStore();
  const canGoBack = ends.back || isEntityRoute(pathname);
  const [home, ...others] = sections;

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const controls = [...event.currentTarget.querySelectorAll<HTMLElement>("a, button")];
    const at = controls.indexOf(document.activeElement as HTMLElement);
    const moves: Record<string, number> = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: controls.length - 1 };
    if (at < 0 || !(event.key in moves)) return;
    event.preventDefault();
    controls[(moves[event.key] + controls.length) % controls.length].focus();
  };

  const link = (section: Section) => (
    <a
      key={section.id}
      href={`#${section.href}`}
      data-nav={section.id}
      aria-label={section.label}
      aria-current={section.id === active ? "page" : undefined}
      className={styles.link}
      onClick={(event) => go(event, section.href)}
    >
      {section.id === active ? <Lens group="beta-top" value={section.id} radius={20} className={styles.light} /> : null}
      <Icon name={section.icon} size={20} />
      <span>{section.label}</span>
    </a>
  );

  return (
    <header className={styles.top} data-window-drag>
      <div className={styles.start} data-no-window-drag>
        <button
          type="button"
          className={styles.round}
          aria-label={t("ui.nav.back")}
          disabled={!canGoBack}
          onClick={() => (ends.back ? void navigate(-1) : void navigate("/library"))}
        >
          <Icon name="back" size={20} />
        </button>
        {ends.forward ? (
          <button type="button" className={styles.round} aria-label={t("ui.nav.forward")} onClick={() => void navigate(1)}>
            <Icon name="forward" size={20} />
          </button>
        ) : null}
      </div>
      <div className={styles.pill} data-away={searchOpen ? "" : undefined} data-no-window-drag onKeyDown={onKeyDown}>
        <a href="#/" className={styles.mark} aria-label="WaVe" onClick={(event) => go(event, "/")}>
          <img data-wave-logo="" src={waveLogo} width={30} height={30} alt="" />
        </a>
        <nav aria-label={t("ui.nav.label")} className={styles.links}>
          {link(home)}
          <button
            type="button"
            className={styles.link}
            data-nav="search"
            aria-label={t("ui.nav.search")}
            aria-expanded={searchOpen}
            {...{ [LAYER_ATTRIBUTE]: "" }}
            onClick={openSearch}
          >
            <Icon name="search" size={20} />
            <span>{t("ui.nav.search")}</span>
          </button>
          {others.map(link)}
        </nav>
        {pins.length > 0 ? (
          <nav aria-label={t("ui.nav.pinned")} className={styles.pins}>
            {pins.map((pin) => (
              <Tooltip key={`${pin.kind}:${pin.id}`} text={pin.title}>
                <a
                  href={`#${pin.href}`}
                  data-pin={pin.kind}
                  aria-label={pin.title}
                  className={styles.pin}
                  onClick={(event) => go(event, pin.href)}
                  onContextMenu={(event) => pinMenu.open(event, [{ label: t("ui.library.unpin"), onSelect: () => unpinEverywhere(pin.kind, pin.id) }])}
                >
                  <PinArt pin={pin} size={30} radius={15} />
                </a>
              </Tooltip>
            ))}
          </nav>
        ) : null}
        <span className={styles.own}>
          <AccountButton className={styles.round} />
          <button
            type="button"
            className={styles.round}
            aria-label={t("ui.nav.settings")}
            aria-pressed={settingsOpen}
            data-nuvo-guard="grid"
            onClick={openSettings}
          >
            <Icon name="settings" size={20} />
          </button>
        </span>
      </div>
      <div className={styles.search} data-open={searchOpen ? "" : undefined}>
        <PaletteField />
      </div>
      <div className={styles.end}>
        <WindowButtons />
      </div>
      {pinMenu.element}
    </header>
  );
}
