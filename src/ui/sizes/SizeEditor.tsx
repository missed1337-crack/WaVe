import { useEffect, useLayoutEffect, useRef, useState, type JSX, type PointerEvent, type WheelEvent } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { Button } from "../components/Button";
import { LAYER_ATTRIBUTE, pushLayer } from "../components/layers";
import { Menu, type MenuItem } from "../components/Menu";
import { Slider } from "../components/Slider";
import { usePlans } from "../plans/plansState";
import { useTranslation } from "../ports/i18n";
import { useModalStore } from "../ports/navigation";
import { useShellStore } from "../shell/shellStore";
import { keepSizes, knobsOf, rangeOf, resetZone, setAll, setSize, useSizes, zonesOf, type Frame, type Knob, type Zone } from "./sizes";
import styles from "./SizeEditor.module.css";

interface Box {
  zone: Zone;
  left: number;
  top: number;
  width: number;
  height: number;
}
type Chosen = Zone | "all";
type Grip = "corner" | "x" | "y";

const HOME: readonly Zone[] = ["title", "covers", "mixes", "shelves"];
/** Bars stick to an edge, so their free side is the one to pull. */
const UPWARD: readonly Zone[] = ["player"];
const SLOP_PX = 6;
const nothing = () => {};

/** Where a part is on the screen. Before Chromium 128 an element with a zoom told its box in its own pixels. */
function boxOf(node: HTMLElement, zone: Zone, scale: number): Box {
  const old = !("currentCSSZoom" in Element.prototype) ? scale : 1;
  const { left, top, width, height } = node.getBoundingClientRect();
  return { zone, left: left * old, top: top * old, width: width * old, height: height * old };
}

function look(zones: readonly Zone[]): Box[] {
  const { sizes } = useSizes.getState();
  const boxes: Box[] = [];
  for (const node of document.querySelectorAll<HTMLElement>("[data-zone]")) {
    const zone = node.dataset.zone as Zone;
    if (!zones.includes(zone)) continue;
    const box = boxOf(node, zone, (sizes[zone]?.size ?? 100) / 100);
    if (box.width > 0 && box.height > 0 && box.top < window.innerHeight && box.top + box.height > 0) boxes.push(box);
  }
  return boxes;
}

/** The corner or the middle of the window where the card covers the least of a part, its handles first of all. */
export function placeCard(box: Omit<Box, "zone"> | undefined, card: { width: number; height: number }, view: { width: number; height: number }): { x: number; y: number } {
  const right = view.width - card.width - CARD_EDGE_PX;
  const bottom = view.height - card.height - CARD_EDGE_PX;
  const middle = { x: (view.width - card.width) / 2, y: (view.height - card.height) / 2 };
  if (!box) return middle;
  const covered = ({ x, y }: { x: number; y: number }) => {
    const across = Math.min(x + card.width, box.left + box.width) - Math.max(x, box.left);
    const down = Math.min(y + card.height, box.top + box.height) - Math.max(y, box.top);
    const handles = [box.left, box.left + box.width / 2, box.left + box.width].flatMap((hx) => [box.top, box.top + box.height / 2, box.top + box.height].map((hy) => [hx, hy]));
    const hit = handles.filter(([hx, hy]) => hx > x - 20 && hx < x + card.width + 20 && hy > y - 20 && hy < y + card.height + 20).length;
    return Math.max(0, across) * Math.max(0, down) + hit * 40_000;
  };
  const spots = [middle, { x: right, y: middle.y }, { x: CARD_EDGE_PX, y: middle.y }, { x: right, y: CARD_EDGE_PX }, { x: right, y: bottom }, { x: CARD_EDGE_PX, y: CARD_EDGE_PX }, { x: CARD_EDGE_PX, y: bottom }];
  return spots.reduce((best, spot) => (covered(spot) < covered(best) ? spot : best));
}
const CARD_EDGE_PX = 60;

export function SizeEditor({ frame }: { frame: Frame }): JSX.Element | null {
  const editing = useSizes((state) => state.editing);
  return editing ? <Editor frame={frame} /> : null;
}

function Editor({ frame }: { frame: Frame }): JSX.Element {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const sizes = useSizes((state) => state.sizes);
  const zones = zonesOf(frame);
  const [chosen, setChosen] = useState<Chosen>("menu");
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [under, setUnder] = useState<Zone | null>(null);
  const [moved, setMoved] = useState<{ x: number; y: number } | null>(null);
  const cover = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const drag = useRef<{ run(x: number, y: number): void } | null>(null);

  const zonesKey = zones.join();
  useEffect(() => {
    let handle = 0;
    let last = "";
    const tick = () => {
      const next = look(zonesKey.split(",") as Zone[]);
      const key = JSON.stringify(next);
      if (key !== last) {
        last = key;
        setBoxes(next);
      }
      handle = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(handle);
  }, [zonesKey]);

  // only the window that is being sized stays open
  const show = (zone: Chosen) => {
    setChosen(zone);
    const modal = useModalStore.getState();
    if (zone === "settings") modal.openSettings();
    else if (modal.settingsOpen) modal.closeSettings();
    usePlans.setState({ open: zone === "windows" });
    if (!frame.phone) useShellStore.getState().setQueueOpen(zone === "queue");
    if (zone !== "all" && HOME.includes(zone)) {
      void navigate("/");
      window.setTimeout(() => document.querySelector(`[data-zone="${zone}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 120);
    }
  };
  const finish = () => {
    show("all");
    useSizes.setState({ editing: false });
  };
  const leave = useRef(finish);
  useLayoutEffect(() => {
    leave.current = finish;
  });
  useEffect(() => pushLayer(() => leave.current()), []);

  /** The innermost part under a point; the editor itself lies over all of them. */
  const partAt = (x: number, y: number): Zone | null => {
    for (const node of document.elementsFromPoint(x, y)) {
      if (cover.current?.contains(node)) continue;
      const zone = node.closest<HTMLElement>("[data-zone]")?.dataset.zone as Zone | undefined;
      if (zone && zones.includes(zone)) return zone;
      if (node.closest(`[${LAYER_ATTRIBUTE}]`)) return null;
    }
    return null;
  };

  const follow = (event: PointerEvent, run: (x: number, y: number) => void) => {
    event.stopPropagation();
    cover.current?.setPointerCapture(event.pointerId);
    drag.current = { run };
  };

  const pull = (event: PointerEvent, box: Box, grip: Grip) => {
    const { zone } = box;
    const start = { x: event.clientX, y: event.clientY };
    const was = (knob: Knob) => sizes[zone]?.[knob] ?? 100;
    const up = UPWARD.includes(zone) || (zone === "menu" && frame.phone);
    const centred = zone === "settings" || zone === "windows" || zone === "player";
    const [size, width, height] = [was("size"), was("width"), was("height")];
    follow(event, (x, y) => {
      const right = zone === "queue" ? start.x - x : x - start.x;
      const down = up ? start.y - y : y - start.y;
      const wider = 1 + (right * (centred ? 2 : 1)) / box.width;
      const taller = 1 + (down * (centred && !up ? 2 : 1)) / box.height;
      if (grip === "x") setSize(zone, "width", width * wider);
      else if (grip === "y") setSize(zone, "height", height * taller);
      else if (zone === "menu" && frame.side) setSize(zone, "size", size * wider);
      else if (up || zone === "menu") setSize(zone, "size", size * taller);
      // the page fills the window whatever its size, so it is pulled by the window's own measure
      else if (zone === "page" || HOME.includes(zone)) setSize(zone, "size", size * (1 + (right + down) / 600));
      else setSize(zone, "size", size * ((wider + taller) / 2));
    });
  };

  const press = (event: PointerEvent) => {
    const start = { x: event.clientX, y: event.clientY, scrolled: false };
    const touch = event.pointerType !== "mouse";
    let last = start.y;
    follow(event, (x, y) => {
      if (!start.scrolled && Math.hypot(x - start.x, y - start.y) < SLOP_PX) return;
      start.scrolled = true;
      if (touch) scroll(last - y);
      last = y;
    });
    pressed.current = start;
  };
  const pressed = useRef<{ x: number; y: number; scrolled: boolean } | null>(null);

  const scroll = (by: number) => {
    const inside = chosen === "settings" ? null : document.querySelector('[data-zone="page"]');
    inside?.scrollBy(0, by);
  };

  const release = () => {
    const at = pressed.current;
    drag.current = null;
    pressed.current = null;
    if (!at || at.scrolled) return;
    const zone = partAt(at.x, at.y);
    if (zone && zone !== chosen) {
      // a press on what is behind an open window closes the window first
      show(zone);
    }
  };

  const carry = (event: PointerEvent) => {
    if ((event.target as Element).closest("button, [role=slider]")) return;
    const box = card.current!.getBoundingClientRect();
    const from = { x: event.clientX - box.left, y: event.clientY - box.top };
    follow(event, (x, y) =>
      setMoved({
        x: Math.min(window.innerWidth - box.width - 8, Math.max(8, x - from.x)),
        y: Math.min(window.innerHeight - 60, Math.max(8, y - from.y)),
      }),
    );
  };

  const main = boxes.filter((box) => box.zone === chosen).at(-1);
  const hovered = under && under !== chosen ? boxes.filter((box) => box.zone === under) : [];
  // the card keeps out of the way of what is being sized; it goes there once for each part, not while one pulls
  const seen = main !== undefined;
  const lately = useRef(main);
  useLayoutEffect(() => {
    lately.current = main;
  });
  useLayoutEffect(() => {
    const node = card.current;
    if (frame.phone || !node) return;
    setMoved(placeCard(lately.current, { width: node.offsetWidth, height: node.offsetHeight }, { width: window.innerWidth, height: window.innerHeight }));
  }, [chosen, seen, frame.phone]);
  const knobs = chosen === "all" ? [] : knobsOf(chosen, frame);
  const high = !moved && frame.phone && (main ? main.top + main.height / 2 > window.innerHeight / 2 : true);
  const samples: MenuItem[] = [
    { label: t("ui.sizes.sample_play"), icon: "play", onSelect: nothing },
    { label: t("ui.sizes.sample_like"), icon: "like", onSelect: nothing },
    { label: t("ui.nav.settings"), icon: "settings", onSelect: nothing },
    { label: t("ui.nav.search"), icon: "search", onSelect: nothing },
  ];
  const all = sizes.page?.size ?? 100;

  return (
    <>
      <Menu open={chosen === "popups"} anchor={null} at={SAMPLE_AT} items={samples} onClose={() => show("all")} />
      {createPortal(
        <div
          ref={cover}
          className={styles.cover}
          data-size-editor=""
          {...{ [LAYER_ATTRIBUTE]: "" }}
          onPointerDown={press}
          onPointerMove={(event) => {
            if (drag.current) drag.current.run(event.clientX, event.clientY);
            else if (event.pointerType === "mouse") setUnder(card.current?.contains(event.target as Node) ? null : partAt(event.clientX, event.clientY));
          }}
          onPointerUp={release}
          onPointerCancel={() => {
            drag.current = null;
            pressed.current = null;
          }}
          onWheel={(event: WheelEvent) => scroll(event.deltaY)}
        >
          {hovered.map((box, index) => (
            <div key={index} className={styles.hover} style={{ left: box.left, top: box.top, width: box.width, height: box.height }}>
              <span>{t(`ui.sizes.zone_${box.zone}`)}</span>
            </div>
          ))}
          {main ? (
            <div className={styles.box} style={{ left: main.left, top: main.top, width: main.width, height: main.height }} data-zone-box={main.zone}>
              {knobs.includes("width") ? (
                <i className={styles.grip} data-grip-side={main.zone === "queue" ? "left" : "right"} onPointerDown={(event) => pull(event, main, "x")} />
              ) : null}
              {knobs.includes("height") ? (
                <i className={styles.grip} data-grip-side={UPWARD.includes(main.zone) ? "top" : "bottom"} onPointerDown={(event) => pull(event, main, "y")} />
              ) : null}
              <i
                className={styles.corner}
                data-corner={`${UPWARD.includes(main.zone) || (main.zone === "menu" && frame.phone) ? "top" : "bottom"}-${main.zone === "queue" ? "left" : "right"}`}
                onPointerDown={(event) => pull(event, main, "corner")}
              />
            </div>
          ) : null}
          <section
            ref={card}
            className={styles.card}
            aria-label={t("ui.sizes.title")}
            data-high={high ? "" : undefined}
            style={moved ? { left: moved.x, top: moved.y, right: "auto", bottom: "auto", translate: "none" } : undefined}
            onPointerDown={(event) => event.stopPropagation()}
            onWheel={(event) => event.stopPropagation()}
          >
            <header className={styles.head} onPointerDown={carry}>
              <b>{t("ui.sizes.title")}</b>
              <Button variant="primary" size="s" onClick={finish}>
                {t("ui.sizes.done")}
              </Button>
            </header>
            <div className={styles.zones} role="group" aria-label={t("ui.sizes.parts")}>
              {(["all", ...zones] as Chosen[]).map((zone) => (
                <button key={zone} type="button" aria-pressed={chosen === zone} data-changed={zone !== "all" && sizes[zone] ? "" : undefined} onClick={() => show(zone)}>
                  {t(`ui.sizes.zone_${zone}`)}
                </button>
              ))}
            </div>
            {chosen === "all" ? (
              <label className={styles.knob}>
                <span>{t("ui.sizes.knob_size")}</span>
                <Slider value={all} min={70} max={140} step={5} label={t("ui.sizes.zone_all")} format={(value) => `${value}%`} onChange={(value) => setAll(value, zones)} />
              </label>
            ) : (
              knobs.map((knob) => {
                const [min, max] = rangeOf(chosen, knob);
                return (
                  <label key={`${chosen}.${knob}`} className={styles.knob}>
                    <span>{t(`ui.sizes.knob_${knob}`)}</span>
                    <Slider value={sizes[chosen]?.[knob] ?? 100} min={min} max={max} step={1} label={t(`ui.sizes.knob_${knob}`)} format={(value) => `${value}%`} onChange={(value) => setSize(chosen, knob, value)} />
                  </label>
                );
              })
            )}
            <footer className={styles.foot}>
              <Button variant="text" size="s" disabled={chosen === "all" || !sizes[chosen]} onClick={() => chosen !== "all" && resetZone(chosen)}>
                {t("ui.sizes.reset")}
              </Button>
              <Button variant="text" size="s" disabled={Object.keys(sizes).length === 0} onClick={() => keepSizes({})}>
                {t("ui.sizes.reset_all")}
              </Button>
            </footer>
          </section>
        </div>,
        document.body,
      )}
    </>
  );
}

const SAMPLE_AT = { x: 150, y: 110 };
