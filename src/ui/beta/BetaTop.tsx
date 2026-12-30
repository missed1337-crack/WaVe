import waveLogo from "@/wave.png";
import type { JSX, KeyboardEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AccountButton } from "../account/AccountButton";
import { useArranged } from "../arrange/arrange";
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
import { useNav } from "../shell/useNav";
import { WindowButtons } from "../shell/WindowButtons";
import styles from "./BetaTop.module.css";

/** The beta's menu on a computer: one long pane along the top edge, a pair to the player along the bottom. */
export function BetaTop(): JSX.Element {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { sections, pins, active, go } = useNav();
  const ends = useHistoryEnds();
  const pinMenu = useContextMenu();
  const settingsOpen = useModalStore((state) => state.settingsOpen);
  const openSettings = useModalStore((state) => state.openSettings);
  const canGoBack = ends.back || isEntityRoute(pathname);
  const menu = useArranged("menu", sections, ({ id }) => id);
  const kept = useArranged("pins", pins, (pin) => `${pin.kind}:${pin.id}`);
  const tail = useArranged("tail", ["account", "settings"], (id) => id);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const controls = [...event.currentTarget.querySelectorAll<HTMLElement>("a")];
    const at = controls.indexOf(document.activeElement as HTMLElement);
    const moves: Record<string, number> = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: controls.length - 1 };
    if (at < 0 || !(event.key in moves)) return;
    event.preventDefault();
    controls[(moves[event.key] + controls.length) % controls.length].focus();
  };

  return (
    <header className={styles.top} data-lens="" data-zone="menu" data-arrange-panel="" data-window-drag>
      <div className={styles.start} data-no-window-drag>
        <a href="#/" className={styles.mark} aria-label="WaVe" onClick={(event) => go(event, "/")}>
          <img data-wave-logo="" src={waveLogo} width={32} height={32} alt="" />
        </a>
        <nav aria-label={t("ui.nav.label")} className={styles.links} data-arrange="menu" onKeyDown={onKeyDown}>
          {menu.items.map((section) => (
            <a
              key={section.id}
              href={`#${section.href}`}
              data-nav={section.id}
              aria-current={section.id === active ? "page" : undefined}
              className={styles.link}
              {...menu.marks(section.id)}
              onClick={(event) => go(event, section.href)}
            >
              {section.id === active ? <Lens group="beta-top" value={section.id} radius={15} className={styles.light} /> : null}
              <span>{section.label}</span>
            </a>
          ))}
        </nav>
      </div>
      <div className={styles.search} data-no-window-drag>
        <button
          type="button"
          className={styles.round}
          aria-label={t("ui.nav.back")}
          disabled={!canGoBack}
          onClick={() => (ends.back ? void navigate(-1) : void navigate("/library"))}
        >
          <Icon name="back" size={20} />
        </button>
        <PaletteField />
        <button type="button" className={styles.round} aria-label={t("ui.nav.forward")} disabled={!ends.forward} onClick={() => void navigate(1)}>
          <Icon name="forward" size={20} />
        </button>
      </div>
      <div className={styles.end} data-no-window-drag>
        {pins.length > 0 ? (
          <nav aria-label={t("ui.nav.pinned")} className={styles.pins} data-arrange="pins" onKeyDown={onKeyDown}>
            {kept.items.map((pin) => (
              <Tooltip key={`${pin.kind}:${pin.id}`} text={pin.title}>
                <a
                  href={`#${pin.href}`}
                  data-pin={pin.kind}
                  aria-label={pin.title}
                  className={styles.pin}
                  {...kept.marks(`${pin.kind}:${pin.id}`)}
                  onClick={(event) => go(event, pin.href)}
                  onContextMenu={(event) => pinMenu.open(event, [{ label: t("ui.library.unpin"), onSelect: () => unpinEverywhere(pin.kind, pin.id) }])}
                >
                  <PinArt pin={pin} size={32} radius={11} />
                </a>
              </Tooltip>
            ))}
          </nav>
        ) : null}
        <span className={styles.tail} data-arrange="tail">
          {tail.items.map((id) => (
            <span key={id} className="arrange-slot" {...tail.marks(id)}>
              {id === "account" ? (
                <AccountButton className={styles.round} />
              ) : (
                <button type="button" className={styles.round} aria-label={t("ui.nav.settings")} aria-pressed={settingsOpen} data-nuvo-guard="grid" onClick={openSettings}>
                  <Icon name="settings" size={20} />
                </button>
              )}
            </span>
          ))}
        </span>
        <span className={styles.divider} aria-hidden="true" />
        <WindowButtons />
      </div>
      {pinMenu.element}
    </header>
  );
}
