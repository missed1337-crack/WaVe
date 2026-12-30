import { useRef } from "react";
import type { JSX } from "react";
import { useLocation } from "react-router-dom";
import { Avatar } from "../account/Avatar";
import { useSync } from "../ports/sync";
import { Icon } from "../icons/Icon";
import type { IconName } from "../icons";
import { useTranslation } from "../ports/i18n";
import { activeNav, type NavItem } from "../shell/navigate";
import { useNav } from "../shell/useNav";
import { useArranged } from "../arrange/arrange";
import { barsSmall, showBars } from "../pure/PureBar";
import { usePure } from "../shell/interfaceMode";
import styles from "./phone.module.css";
import { useTabBarDrag } from "./useTabBarDrag";

const ICONS: Record<NavItem, IconName> = {
  home: "rail-home",
  search: "rail-search",
  library: "rail-library",
  recognize: "rail-recognize",
  stats: "rail-stats",
};

/** Four navigation destinations in the pill, with Search in its own draggable button. */
export function TabBar(): JSX.Element {
  const { t } = useTranslation();
  const { sections, go } = useNav();
  const status = useSync();
  const pure = usePure();
  const { pathname, search } = useLocation();
  const previous = useRef("/");
  const active = pathname === "/profile" ? "profile" : activeNav(pathname);
  const place = (id: NavItem) => sections.find((section) => section.id === id)!;
  const { items: tabs, marks } = useArranged(
    "menu",
    [place("home"), place("library"), place("stats"), { id: "profile" as const, label: t("ui.account.title"), href: "/profile" }],
    ({ id }) => id,
  );
  const dragHandlers = useTabBarDrag(tabs.findIndex(tab => tab.id === active), !pure);
  return (
    <div
      {...dragHandlers}
      onClickCapture={(event) => {
        // the bars that have stepped aside come back first
        if (barsSmall() && event.target instanceof Element && event.target.closest("nav")) {
          event.preventDefault();
          event.stopPropagation();
          showBars();
        } else dragHandlers.onClickCapture(event);
      }}
      className={styles.dock} data-zone="menu" onDragStart={event => event.preventDefault()}>
      <nav className={styles.tabs} aria-label={t("ui.nav.label")} data-arrange="menu">
        {tabs.map(({ id, label, href }) => (
          <a
            key={id}
            draggable={false}
            aria-label={label}
            href={`#${href}`}
            data-nav={id}
            aria-current={id === active ? "page" : undefined}
            className={styles.tab}
            {...marks(id)}
            onClick={(event) => go(event, href)}
          >
            <span className={styles.tabIcon}>
              {id === "profile" ? <Avatar account={status?.account ?? null} size={pure ? 26 : 30} /> : <Icon name={ICONS[id]} size={24} />}
            </span>
            {pure ? <span className={styles.tabName}>{label}</span> : null}
          </a>
        ))}
      </nav>
      <a
        draggable={false}
        aria-label={t("ui.nav.search")}
        href="#/search"
        data-nav="search"
        aria-current={active === "search" ? "page" : undefined}
        className={styles.searchTab}
        onClick={(event) => {
          if (active !== "search") previous.current = pathname + search;
          go(event, active === "search" ? previous.current : "/search");
        }}
      >
        <Icon name={ICONS.search} size={24} />
      </a>
    </div>
  );
}
