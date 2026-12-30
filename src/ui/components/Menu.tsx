import { useEffect } from "react";
import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type JSX, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../icons/Icon";
import { playIcons } from "../icons/iconMotion";
import type { IconName } from "../icons";
import { POPOVER_SHIFT_PX } from "../motion";
import { Scrim } from "../phone/Scrim";
import { phone } from "../ports/platform";
import { useZoneScale } from "../sizes/sizes";
import { clamp, EDGE_PX, LAYER_ATTRIBUTE, useLayer, usePresence } from "./layers";
import { Cover } from "./Cover";
import styles from "./Menu.module.css";

export type MenuAction = { label: string; onSelect(): void; danger?: boolean; disabled?: boolean; icon?: IconName; tour?: string; note?: string; checked?: boolean; /** Its word in the row of quick actions at the top, where it stands with its picture above it. */ quick?: string };
export type MenuGroup = { label: string; items: MenuItem[]; icon?: IconName; disabled?: boolean };
export type MenuItem = MenuAction | MenuGroup | "separator";
/** What the menu is about: a song, an album, a playlist. */
export interface MenuHead {
  title: string;
  line?: string;
  cover?: string | null;
}

export interface MenuProps {
  open: boolean;
  anchor: HTMLElement | null;
  onClose: () => void;
  items: MenuItem[];
  at?: { x: number; y: number };
  className?: string;
  head?: MenuHead;
}

const GAP_PX = phone ? 8 : 4;

/** What the phone keeps for its own bars at the top and the bottom of the screen. */
function bar(side: "top" | "bottom"): number {
  return phone ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue(`--sys-${side}`)) || 0 : 0;
}

interface Place {
  left: number;
  top: number;
  flipX: boolean;
  flipY: boolean;
}

function placeMenu(anchor: HTMLElement | null, at: MenuProps["at"], width: number, height: number): Place {
  const viewWidth = window.innerWidth;
  const viewHeight = window.innerHeight - bar("bottom");
  const topEdge = EDGE_PX + bar("top");
  const box = at ? { left: at.x, right: at.x, top: at.y, bottom: at.y } : anchor?.getBoundingClientRect();
  if (!box) return { left: EDGE_PX, top: topEdge, flipX: false, flipY: false };
  const gap = at ? 0 : GAP_PX;
  const flipX = box.left + width > viewWidth - EDGE_PX;
  const flipY = box.bottom + gap + height > viewHeight - EDGE_PX;
  return {
    left: clamp(flipX ? box.right - width : box.left, EDGE_PX, viewWidth - width - EDGE_PX),
    top: clamp(flipY ? box.top - gap - height : box.bottom + gap, topEdge, viewHeight - height - EDGE_PX),
    flipX,
    flipY,
  };
}

export function isMenuGroup(item: MenuItem): item is MenuGroup {
  return item !== "separator" && "items" in item;
}

const isQuick = (item: MenuItem): item is MenuAction => item !== "separator" && "quick" in item && !!item.quick;

/** The items under the quick row with their places in the whole list; no line stands first, last or twice. */
function listed(items: MenuItem[]): [MenuItem, number][] {
  const rest = items.map((item, index): [MenuItem, number] => [item, index]).filter(([item]) => !isQuick(item));
  return rest.filter(([item], at) => item !== "separator" || (at > 0 && at < rest.length - 1 && rest[at - 1][0] !== "separator"));
}

export function Menu({ open, anchor, onClose, items, at, className, head }: MenuProps): JSX.Element | null {
  const phase = usePresence(open);
  const scale = useZoneScale("popups");
  const panelRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [lit, setLit] = useState<{ node: HTMLElement; left: number; top: number; width: number; height: number; danger: boolean } | null>(null);
  const mounted = phase !== null;

  // quiet: the menu itself takes the focus, no row is chosen until a key or the pointer chooses it
  useLayer(open, panelRef, { onEscape: onClose, returnTo: anchor, quiet: true, onOutside: onClose });

  const opening = open ? `${at?.x},${at?.y}` : null;
  const [openedAt, setOpenedAt] = useState(opening);
  if (openedAt !== opening) {
    setOpenedAt(opening);
    setExpanded(null);
  }

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!mounted || !panel) {
      setPlace(null);
      setLit(null);
      return;
    }
    // Keep the last anchor position through the exit animation.
    if (!open) return;
    const update = () => setPlace(placeMenu(anchor, at, panel.offsetWidth * scale, panel.offsetHeight * scale));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [mounted, open, anchor, at, items, expanded, scale]);

  useEffect(() => {
    if (mounted && open) playIcons(panelRef.current);
  }, [mounted, open]);

  const light = useCallback((node: HTMLElement | null) => {
    setLit(node ? { node, left: node.offsetLeft, top: node.offsetTop, width: node.offsetWidth, height: node.offsetHeight, danger: node.hasAttribute("data-danger") } : null);
  }, []);

  if (!mounted) return null;

  const select = (item: MenuAction) => {
    onClose();
    item.onSelect();
  };

  const toggle = (index: number, focusFirst: boolean) => {
    const next = expanded === index ? null : index;
    setExpanded(next);
    if (next === null || !focusFirst) return;
    requestAnimationFrame(() => {
      const first = panelRef.current?.querySelector<HTMLElement>(`[data-group="${index}"] [role="menuitem"]`);
      first?.focus();
      light(first ?? null);
    });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')].filter(
      (node) => !node.closest("[data-group]:not([data-open])"),
    );
    const active = document.activeElement as HTMLButtonElement;
    const current = lit ? buttons.indexOf(active) : -1;
    const reach = (node: HTMLButtonElement | undefined) => {
      node?.focus();
      if (node) light(node);
    };
    const focusAt = (index: number) => reach(buttons[(index + buttons.length) % buttons.length]);
    const parent = active?.closest<HTMLElement>("[data-group]");
    if (event.key === "ArrowDown") focusAt(current + 1);
    else if (event.key === "ArrowUp") focusAt(current < 0 ? -1 : current - 1);
    else if (event.key === "Home") focusAt(0);
    else if (event.key === "End") focusAt(-1);
    else if (event.key === "ArrowRight" && active?.hasAttribute("aria-expanded")) {
      if (active.getAttribute("aria-expanded") === "false") toggle(Number(active.dataset.index), true);
    } else if (event.key === "ArrowLeft" && parent) {
      setExpanded(null);
      reach(panelRef.current?.querySelector<HTMLButtonElement>(`[data-index="${parent.dataset.group}"]`) ?? undefined);
    } else if (event.key === "Enter" && current >= 0) buttons[current].click();
    else if (event.key === "Tab") onClose();
    else if (event.key.length === 1 && event.key !== " " && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const letter = event.key.toLocaleLowerCase();
      const order = buttons.map((_, step) => buttons[(current + 1 + step) % buttons.length]);
      reach(order.find((node) => node.textContent?.toLocaleLowerCase().startsWith(letter)));
    } else return;
    event.preventDefault();
  };

  const style = {
    left: (place?.left ?? 0) / scale,
    top: (place?.top ?? 0) / scale,
    transformOrigin: `${place?.flipX ? "100%" : "0"} ${place?.flipY ? "100%" : "0"}`,
    "--shift": `${place?.flipY ? POPOVER_SHIFT_PX : -POPOVER_SHIFT_PX}px`,
  } as CSSProperties;

  const row = (item: MenuAction | MenuGroup, key: string | number, nested: boolean, index?: number) => {
    const group = isMenuGroup(item);
    const open = group && expanded === index;
    return (
      <button
        key={key}
        type="button"
        role="menuitem"
        tabIndex={-1}
        className={styles.item}
        aria-current={(!group && item.checked) || undefined}
        aria-label={!group && item.quick ? item.label : undefined}
        disabled={item.disabled}
        data-nested={nested ? "" : undefined}
        data-danger={!group && item.danger ? "" : undefined}
        data-index={group ? index : undefined}
        data-tour={group ? undefined : item.tour}
        aria-expanded={group ? open : undefined}
        onClick={() => (group ? toggle(index!, false) : select(item))}
        onPointerMove={(event) => {
          const node = event.currentTarget;
          if (lit?.node === node) return;
          node.focus({ preventScroll: true });
          light(node);
        }}
        onFocus={(event) => {
          if (event.currentTarget.matches(":focus-visible")) light(event.currentTarget);
        }}
      >
        {item.icon ? <Icon name={item.icon} size={24} className={styles.icon} /> : null}
        <span className={styles.label}>{(!group && item.quick) || item.label}</span>
        {!group && item.note ? <span className={styles.note}>{item.note}</span> : null}
        {!group && item.checked ? <Icon name="check" size={20} className={styles.chosen} /> : null}
        {group ? <Icon name="chevron-down" size={18} className={styles.chevron} /> : null}
      </button>
    );
  };

  const menu = (
    <div
      ref={panelRef}
      role="menu"
      data-zone="popups"
      tabIndex={-1}
      className={className ? `${styles.menu} ${className}` : styles.menu}
      style={style}
      data-state={phase}
      onKeyDown={onKeyDown}
      onPointerLeave={() => {
        panelRef.current?.focus({ preventScroll: true });
        light(null);
      }}
      {...{ [LAYER_ATTRIBUTE]: "" }}
    >
      {lit ? (
        <span
          aria-hidden
          className={styles.lit}
          data-danger={lit.danger ? "" : undefined}
          style={{ transform: `translate(${lit.left}px, ${lit.top}px)`, width: lit.width, height: lit.height }}
        />
      ) : null}
      {head ? (
        <div className={styles.head}>
          <Cover src={head.cover ?? ""} size={40} radius={10} />
          <span className={styles.about}>
            <b>{head.title}</b>
            {head.line ? <span>{head.line}</span> : null}
          </span>
        </div>
      ) : null}
      {items.some(isQuick) ? <div className={styles.quick}>{items.map((item, index) => (isQuick(item) ? row(item, index, false) : null))}</div> : null}
      {listed(items).map(([item, index]) => {
        if (item === "separator") return <div key={`separator-${index}`} role="separator" className={styles.separator} />;
        if (!isMenuGroup(item)) return row(item, index, false);
        return (
          <div key={index} className={styles.group}>
            {row(item, index, false, index)}
            <div role="group" aria-label={item.label} className={styles.children} data-group={index} data-open={expanded === index ? "" : undefined}>
              {item.items.map((child, step) => (child === "separator" || isMenuGroup(child) ? null : row(child, step, true)))}
            </div>
          </div>
        );
      })}
    </div>
  );
  return createPortal(
    <>
      <Scrim state={phase} />
      {menu}
    </>,
    document.body,
  );
}

export function useContextMenu(): {
  open: (event: { clientX: number; clientY: number; preventDefault(): void }, items: MenuItem[], head?: MenuHead) => void;
  element: JSX.Element | null;
} {
  const [menu, setMenu] = useState<{ at: { x: number; y: number }; items: MenuItem[]; head?: MenuHead; open: boolean } | null>(null);
  const open = useCallback((event: { clientX: number; clientY: number; preventDefault(): void }, items: MenuItem[], head?: MenuHead) => {
    event.preventDefault();
    setMenu({ at: { x: event.clientX, y: event.clientY }, items, head, open: true });
  }, []);
  const close = useCallback(() => setMenu((current) => current && { ...current, open: false }), []);
  const element = menu ? <Menu open={menu.open} anchor={null} at={menu.at} items={menu.items} head={menu.head} onClose={close} /> : null;
  return { open, element };
}
