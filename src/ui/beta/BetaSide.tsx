import waveLogo from "@/wave.png";
import { useEffect, useRef, type JSX, type KeyboardEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AccountButton } from "../account/AccountButton";
import { useArranged } from "../arrange/arrange";
import { LAYER_ATTRIBUTE } from "../components/layers";
import { Lens } from "../components/Lens";
import { useContextMenu } from "../components/Menu";
import { Tooltip } from "../components/Tooltip";
import { Icon } from "../icons/Icon";
import { playIcons } from "../icons/iconMotion";
import { useTranslation } from "../ports/i18n";
import { useModalStore } from "../ports/navigation";
import { unpinEverywhere } from "../screens/entity/entityActions";
import { PaletteField } from "../screens/palette/Palette";
import { useHistoryEnds } from "../shell/history";
import { isEntityRoute } from "../shell/navigate";
import { PinArt } from "../shell/PinArt";
import { useNav } from "../shell/useNav";
import { WindowButtons } from "../shell/WindowButtons";
import styles from "./BetaSide.module.css";

/** What the pane takes from the left edge, its margin included; mirrors .side in the styles. */
export const BETA_SIDE = 82;

/** The beta's menu on a computer: a pane of glass along the left edge, a picture for every section and nothing else. */
export function BetaSide(): JSX.Element {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { sections, pins, active, go } = useNav();
  const ends = useHistoryEnds();
  const pinMenu = useContextMenu();
  const searchOpen = useModalStore((state) => state.searchOpen);
  const openSearch = useModalStore((state) => state.openSearch);
  const closeSearch = useModalStore((state) => state.closeSearch);
  const settingsOpen = useModalStore((state) => state.settingsOpen);
  const openSettings = useModalStore((state) => state.openSettings);
  const side = useRef<HTMLElement>(null);
  useEffect(() => playIcons(side.current, 700), []);
  const canGoBack = ends.back || isEntityRoute(pathname);
  const [home, ...others] = sections;
  const menu = useArranged("menu", [home, { id: "search" as const, icon: "search" as const, label: t("ui.nav.search"), href: "" }, ...others], ({ id }) => id);
  const kept = useArranged("pins", pins, (pin) => `${pin.kind}:${pin.id}`);
  const tail = useArranged("tail", ["account", "settings"], (id) => id);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const controls = [...event.currentTarget.querySelectorAll<HTMLElement>("a, button")];
    const at = controls.indexOf(document.activeElement as HTMLElement);
    const moves: Record<string, number> = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: controls.length - 1 };
    if (at < 0 || !(event.key in moves)) return;
    event.preventDefault();
    controls[(moves[event.key] + controls.length) % controls.length].focus();
  };

  return (
    <>
      <aside ref={side} className={styles.side} data-lens="" data-zone="menu" data-arrange-panel="" data-no-window-drag>
        <a href="#/" className={styles.mark} aria-label="WaVe" data-no-window-drag onClick={(event) => go(event, "/")}>
          <img data-wave-logo="" src={waveLogo} width={32} height={32} alt="" />
        </a>
        <nav aria-label={t("ui.nav.label")} className={styles.group} data-arrange="menu" data-no-window-drag onKeyDown={onKeyDown}>
          {menu.items.map(({ id, icon, label, href }) => (
            <Tooltip key={id} text={label} side="right">
              {id === "search" ? (
                <button
                  type="button"
                  className={styles.item}
                  data-nav="search"
                  aria-label={label}
                  aria-expanded={searchOpen}
                  {...menu.marks(id)}
                  {...{ [LAYER_ATTRIBUTE]: "" }}
                  onClick={searchOpen ? closeSearch : openSearch}
                >
                  <Icon name={icon} size={24} />
                </button>
              ) : (
                <a href={`#${href}`} data-nav={id} aria-label={label} aria-current={id === active ? "page" : undefined} className={styles.item} {...menu.marks(id)} onClick={(event) => go(event, href)}>
                  {id === active ? <Lens group="beta-side" value={id} radius={18} className={styles.light} /> : null}
                  <Icon name={icon} size={24} />
                </a>
              )}
            </Tooltip>
          ))}
        </nav>
        <div className={styles.middle}>
          {pins.length > 0 ? (
            <nav aria-label={t("ui.nav.pinned")} className={styles.pins} data-arrange="pins" data-no-window-drag onKeyDown={onKeyDown}>
              {kept.items.map((pin) => (
                <Tooltip key={`${pin.kind}:${pin.id}`} text={pin.title} side="right">
                  <a
                    href={`#${pin.href}`}
                    data-pin={pin.kind}
                    aria-label={pin.title}
                    className={styles.pin}
                    {...kept.marks(`${pin.kind}:${pin.id}`)}
                    onClick={(event) => go(event, pin.href)}
                    onContextMenu={(event) => pinMenu.open(event, [{ label: t("ui.library.unpin"), onSelect: () => unpinEverywhere(pin.kind, pin.id) }])}
                  >
                    <PinArt pin={pin} size={44} radius={15} />
                  </a>
                </Tooltip>
              ))}
            </nav>
          ) : null}
        </div>
        <div className={styles.group} data-arrange="tail" data-no-window-drag>
          {tail.items.map((id) => (
            <span key={id} className="arrange-slot" {...tail.marks(id)}>
              {id === "account" ? (
                <AccountButton className={styles.round} />
              ) : (
                <Tooltip text={t("ui.nav.settings")} side="right">
                  <button type="button" className={styles.round} aria-label={t("ui.nav.settings")} aria-pressed={settingsOpen} data-nuvo-guard="grid" onClick={openSettings}>
                    <Icon name="settings" size={24} />
                  </button>
                </Tooltip>
              )}
            </span>
          ))}
        </div>
      </aside>
      <header className={styles.top} data-window-drag>
        <div className={styles.moves} data-no-window-drag>
          <button
            type="button"
            className={styles.round}
            aria-label={t("ui.nav.back")}
            disabled={!canGoBack}
            onClick={() => (ends.back ? void navigate(-1) : void navigate("/library"))}
          >
            <Icon name="back" size={20} />
          </button>
          <button type="button" className={styles.round} aria-label={t("ui.nav.forward")} disabled={!ends.forward} onClick={() => void navigate(1)}>
            <Icon name="forward" size={20} />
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
