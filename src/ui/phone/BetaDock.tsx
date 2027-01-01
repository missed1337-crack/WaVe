import { useEffect, useRef, useState, type CSSProperties, type JSX, type MouseEvent as Press } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useLocation } from "react-router-dom";
import { Avatar } from "../account/Avatar";
import { pushLayer } from "../components/layers";
import { Icon } from "../icons/Icon";
import { playIcons } from "../icons/iconMotion";
import type { IconName } from "../icons";
import { Subscription } from "../free/Subscription";
import { useTranslation } from "../ports/i18n";
import { useModalStore } from "../ports/navigation";
import { usePlayerStore } from "../ports/player";
import { useSync } from "../ports/sync";
import { activeNav, type NavItem } from "../shell/navigate";
import { useNav } from "../shell/useNav";
import { useArranged } from "../arrange/arrange";
import { useTabBarDrag } from "./useTabBarDrag";
import styles from "./BetaDock.module.css";

const ICONS: Record<NavItem, IconName> = {
  home: "rail-home",
  search: "rail-search",
  library: "rail-library",
  recognize: "rail-recognize",
  stats: "rail-stats",
};
const QUICK: NavItem[] = ["home", "library", "stats"];
const BAR = 66;
const ROW = 50;
/** «Subscription» under the rows, with the gap above it. */
const PANE = 66;
const PAD = 8;
/** The corner of a tile where it meets another one. */
const JOINT = 14;
const SPRING = { type: "spring", stiffness: 420, damping: 34, mass: 0.9 } as const;

interface Section {
  id: NavItem;
  label: string;
  href: string;
}

/** The folded bar: a drop of glass lies on the open section. A finger that rests on the bar lifts it and carries it along;
 *  where it is let go, that section opens, and at the arrows the whole menu does. */
function Bar({ sections, active, go, unfold }: { sections: Section[]; active: string | null; go(event: Press<HTMLAnchorElement>, href: string): void; unfold(): void }): JSX.Element {
  const { t } = useTranslation();
  const { items, marks } = useArranged("menu", sections, ({ id }) => id);
  const { ref, ...drag } = useTabBarDrag(items.findIndex(({ id }) => id === active));
  return (
    <div ref={ref} {...drag} className={styles.bar} onDragStart={(event) => event.preventDefault()}>
      <div className={styles.track} style={{ "--stops": items.length + 1 } as CSSProperties} data-arrange="menu" data-drop-track="" data-resting={items.some(({ id }) => id === active) ? "" : undefined}>
        {items.map(({ id, label, href }) => (
          <a key={id} {...marks(id)} data-stop="" draggable={false} href={`#${href}`} data-nav={id} aria-label={label} aria-current={id === active ? "page" : undefined} className={styles.tab} onClick={(event) => go(event, href)}>
            <Icon name={ICONS[id]} size={24} />
          </a>
        ))}
        <button type="button" data-stop="" className={styles.tab} aria-label={t("ui.beta.menu")} aria-expanded={false} onClick={unfold}>
          <span className={styles.arrows}>
            <Icon name="chevron-up" size={16} />
            <Icon name="chevron-down" size={16} />
          </span>
        </button>
      </div>
    </div>
  );
}

/** The pill at the bottom that grows into the whole menu and folds back. */
export function BetaDock(): JSX.Element {
  const { t } = useTranslation();
  const { sections, go } = useNav();
  const account = useSync()?.account ?? null;
  const openSettings = useModalStore((state) => state.openSettings);
  const { pathname, search } = useLocation();
  const previous = useRef("/");
  const dock = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const song = usePlayerStore((state) => state.currentTrack !== null);
  const joint = song ? JOINT : BAR / 2;
  const active = pathname === "/profile" ? "profile" : activeNav(pathname);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    playIcons(dock.current);
    const leave = pushLayer(() => setOpen(false));
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !dock.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside, true);
    return () => {
      leave();
      document.removeEventListener("pointerdown", outside, true);
    };
  }, [open]);

  const rows = [
    ...sections.map(({ id, label, href }) => ({ id: id as string, label, icon: <Icon name={ICONS[id]} size={24} />, href, run: undefined })),
    { id: "profile", label: t("ui.account.title"), icon: <Avatar account={account} size={26} />, href: "/profile", run: undefined },
    { id: "settings", label: t("ui.nav.settings"), icon: <Icon name="settings" size={24} />, href: undefined, run: openSettings },
  ];

  return (
    <div ref={dock} className={styles.dock} data-zone="menu" data-song={song ? "" : undefined}>
      <motion.nav
        className={styles.pill}
        data-lens=""
        aria-label={t("ui.nav.label")}
        initial={false}
        animate={{
          height: open ? rows.length * ROW + PANE + PAD * 2 : BAR,
          borderTopLeftRadius: open ? 30 : joint,
          borderTopRightRadius: open ? 30 : joint,
          borderBottomRightRadius: joint,
          borderBottomLeftRadius: BAR / 2,
        }}
        transition={SPRING}
      >
        <AnimatePresence initial={false} mode="popLayout">
          {open ? (
            <motion.div key="menu" className={styles.menu} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.1 } }}>
              {rows.map(({ id, label, icon, href, run }, index) => {
                const inside = (
                  <>
                    <span className={styles.icon}>{icon}</span>
                    {label}
                  </>
                );
                const motionProps = {
                  className: styles.row,
                  "aria-current": id === active ? ("page" as const) : undefined,
                  initial: { opacity: 0, y: 26, filter: "blur(6px)" },
                  animate: { opacity: 1, y: 0, filter: "blur(0px)" },
                  transition: { ...SPRING, delay: (rows.length - index) * 0.022 },
                };
                return href ? (
                  <motion.a key={id} {...motionProps} draggable={false} href={`#${href}`} onClick={(event) => go(event, href)}>
                    {inside}
                  </motion.a>
                ) : (
                  <motion.button
                    key={id}
                    {...motionProps}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      run?.();
                    }}
                  >
                    {inside}
                  </motion.button>
                );
              })}
              <motion.div className={styles.subscription} initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={SPRING}>
                <Subscription onLeave={() => setOpen(false)} />
              </motion.div>
            </motion.div>
          ) : (
            <motion.div key="bar" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, transition: { duration: 0.08 } }}>
              <Bar sections={sections.filter(({ id }) => QUICK.includes(id))} active={active} go={go} unfold={() => setOpen(true)} />
            </motion.div>
          )}
        </AnimatePresence>
      </motion.nav>
      <a
        draggable={false}
        aria-label={t("ui.nav.search")}
        href="#/search"
        data-nav="search"
        aria-current={active === "search" ? "page" : undefined}
        className={styles.search}
        data-lens=""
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
