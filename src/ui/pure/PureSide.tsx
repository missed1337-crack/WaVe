import waveLogo from "@/wave.png";
import type { JSX, KeyboardEvent, ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AccountButton } from "../account/AccountButton";
import { useArranged } from "../arrange/arrange";
import { LAYER_ATTRIBUTE } from "../components/layers";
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
import { setPureWide, usePureSide } from "./sideWidth";
import styles from "./PureSide.module.css";

/** The names say it all in the wide pane; the narrow one tells them under the pointer. */
function Named({ text, wide, children }: { text: string; wide: boolean; children: ReactNode }): JSX.Element {
  return wide ? <>{children}</> : <Tooltip text={text} side="right">{children as JSX.Element}</Tooltip>;
}

/** The menu of the system design on a computer: a floating sidebar, and the page's own strip over it. */
export function PureSide(): JSX.Element {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { sections, pins, active, go } = useNav();
  const ends = useHistoryEnds();
  const pinMenu = useContextMenu();
  const wide = usePureSide((state) => state.wide);
  const searchOpen = useModalStore((state) => state.searchOpen);
  const openSearch = useModalStore((state) => state.openSearch);
  const closeSearch = useModalStore((state) => state.closeSearch);
  const settingsOpen = useModalStore((state) => state.settingsOpen);
  const openSettings = useModalStore((state) => state.openSettings);
  const canGoBack = ends.back || isEntityRoute(pathname);
  const [home, ...others] = sections;
  const menu = useArranged("menu", [{ id: "search" as const, icon: "search" as const, label: t("ui.nav.search"), href: "" }, home, ...others], ({ id }) => id);
  const kept = useArranged("pins", pins, (pin) => `${pin.kind}:${pin.id}`);
  const tail = useArranged("tail", ["account", "settings"], (id) => id);
  const here = (href: string) => `#${href}` === `#${pathname}${window.location.hash.includes("?") ? window.location.hash.slice(window.location.hash.indexOf("?")) : ""}`;

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const controls = [...event.currentTarget.querySelectorAll<HTMLElement>("a, button")];
    const at = controls.indexOf(document.activeElement as HTMLElement);
    const moves: Record<string, number> = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: controls.length - 1 };
    if (at < 0 || !(event.key in moves)) return;
    event.preventDefault();
    controls[(moves[event.key] + controls.length) % controls.length].focus();
  };
  const turn = t(wide ? "ui.nav.hide_names" : "ui.nav.show_names");

  return (
    <>
      <aside className={styles.side} data-wide={wide ? "" : undefined} data-lens="" data-zone="menu" data-window-drag>
        <div className={styles.head}>
          {wide ? (
            <a href="#/" className={styles.mark} aria-label="WaVe" data-no-window-drag onClick={(event) => go(event, "/")}>
              <img data-wave-logo="" src={waveLogo} width={26} height={26} alt="" />
              <span>WaVe</span>
            </a>
          ) : null}
          <Tooltip text={turn} side="right">
            <button type="button" className={styles.turn} aria-label={turn} aria-expanded={wide} data-no-window-drag onClick={() => setPureWide(!wide)}>
              <Icon name="rail-names" size={20} />
            </button>
          </Tooltip>
        </div>
        <nav aria-label={t("ui.nav.label")} className={styles.group} data-arrange="menu" data-no-window-drag onKeyDown={onKeyDown}>
          {menu.items.map(({ id, icon, label, href }) => (
            <Named key={id} text={label} wide={wide}>
              {id === "search" ? (
                <button
                  type="button"
                  className={styles.item}
                  data-nav="search"
                  data-field=""
                  aria-label={label}
                  aria-expanded={searchOpen}
                  {...menu.marks(id)}
                  {...{ [LAYER_ATTRIBUTE]: "" }}
                  onClick={searchOpen ? closeSearch : openSearch}
                >
                  <Icon name={icon} size={20} />
                  <span className={styles.name}>{label}</span>
                </button>
              ) : (
                <a href={`#${href}`} data-nav={id} aria-label={label} aria-current={id === active ? "page" : undefined} className={styles.item} {...menu.marks(id)} onClick={(event) => go(event, href)}>
                  <Icon name={icon} size={20} />
                  <span className={styles.name}>{label}</span>
                </a>
              )}
            </Named>
          ))}
        </nav>
        <div className={styles.middle}>
          {pins.length > 0 ? (
            <>
              <span className={styles.label} aria-hidden="true">
                {t("ui.nav.pinned")}
              </span>
              <nav aria-label={t("ui.nav.pinned")} className={styles.group} data-arrange="pins" data-no-window-drag onKeyDown={onKeyDown}>
                {kept.items.map((pin) => (
                  <Named key={`${pin.kind}:${pin.id}`} text={pin.title} wide={wide}>
                    <a
                      href={`#${pin.href}`}
                      data-pin={pin.kind}
                      aria-label={pin.title}
                      aria-current={here(pin.href) ? "page" : undefined}
                      className={styles.item}
                      {...kept.marks(`${pin.kind}:${pin.id}`)}
                      onClick={(event) => go(event, pin.href)}
                      onContextMenu={(event) => pinMenu.open(event, [{ label: t("ui.library.unpin"), onSelect: () => unpinEverywhere(pin.kind, pin.id) }])}
                    >
                      <PinArt pin={pin} size={26} radius={6} />
                      <span className={styles.name}>{pin.title}</span>
                    </a>
                  </Named>
                ))}
              </nav>
            </>
          ) : null}
        </div>
        <div className={styles.tail} data-arrange="tail" data-no-window-drag>
          {tail.items.map((id) => (
            <span key={id} className="arrange-slot" data-slot={id} {...tail.marks(id)}>
              {id === "account" ? (
                <AccountButton className={styles.account} nameClass={wide ? styles.name : undefined} />
              ) : (
                <Tooltip text={t("ui.nav.settings")} side="right">
                  <button type="button" className={styles.turn} aria-label={t("ui.nav.settings")} aria-pressed={settingsOpen} data-nuvo-guard="grid" onClick={openSettings}>
                    <Icon name="settings" size={20} />
                  </button>
                </Tooltip>
              )}
            </span>
          ))}
        </div>
      </aside>
      <header className={styles.top} data-window-drag>
        <div className={styles.moves} data-lens="" data-idle={canGoBack || ends.forward ? undefined : ""} data-no-window-drag>
          <button type="button" aria-label={t("ui.nav.back")} disabled={!canGoBack} onClick={() => (ends.back ? void navigate(-1) : void navigate("/library"))}>
            <Icon name="back" size={18} />
          </button>
          <button type="button" aria-label={t("ui.nav.forward")} disabled={!ends.forward} onClick={() => void navigate(1)}>
            <Icon name="forward" size={18} />
          </button>
        </div>
        <div className={styles.search} data-open={searchOpen ? "" : undefined}>
          <PaletteField />
        </div>
        <WindowButtons />
      </header>
      {pinMenu.element}
    </>
  );
}
