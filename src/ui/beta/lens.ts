/** The rim of a pane, in pixels, where the light bends, and how far it looks aside at the very edge. */
const RIM = 30;
const REACH = 34;
/** Red is bent the most and blue the least, as in real glass. */
const SPREAD = [1, 0.93, 0.86];
/** A picture half the size is smooth enough and four times cheaper. */
const FINE = 0.5;

/** How far a point inside a rounded box is from its edge, and which way the edge lies. */
export function rim(x: number, y: number, width: number, height: number, radius: number): { depth: number; nx: number; ny: number } {
  const px = x - width / 2;
  const py = y - height / 2;
  const qx = Math.abs(px) - (width / 2 - radius);
  const qy = Math.abs(py) - (height / 2 - radius);
  const sx = Math.sign(px) || 1;
  const sy = Math.sign(py) || 1;
  if (qx > 0 && qy > 0) {
    const far = Math.hypot(qx, qy);
    return { depth: radius - far, nx: (sx * qx) / far, ny: (sy * qy) / far };
  }
  return qx > qy ? { depth: radius - qx, nx: sx, ny: 0 } : { depth: radius - qy, nx: 0, ny: sy };
}

const maps = new Map<string, string>();

/** A picture of where every point of the pane looks: straight through in the middle, towards the middle at the rim. */
function lensMap(width: number, height: number, radius: number): string {
  const key = `${width}x${height}x${radius}`;
  const known = maps.get(key);
  if (known) return known;
  const w = Math.max(2, Math.round(width * FINE));
  const h = Math.max(2, Math.round(height * FINE));
  const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const context = canvas.getContext("2d");
  if (!context) return "";
  const picture = context.createImageData(w, h);
  const bezel = Math.min(RIM, Math.min(width, height) * 0.42);
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1) {
      const { depth, nx, ny } = rim((x + 0.5) / FINE, (y + 0.5) / FINE, width, height, radius);
      const near = Math.min(1, Math.max(0, 1 - depth / bezel));
      const pull = 1 - Math.sqrt(1 - near * near);
      picture.data.set([128 - nx * pull * 127, 128 - ny * pull * 127, 128, 255], (y * w + x) * 4);
    }
  context.putImageData(picture, 0, 0);
  const url = canvas.toDataURL("image/png");
  if (maps.size > 40) maps.clear();
  maps.set(key, url);
  return url;
}

const ONLY = ["1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0", "0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0", "0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"];

function filterMarkup(width: number, height: number, radius: number): string {
  const bend = SPREAD.map(
    (part, at) =>
      `<feDisplacementMap in="SourceGraphic" in2="map" scale="${(REACH * 2 * part).toFixed(1)}" xChannelSelector="R" yChannelSelector="G" result="d${at}"/>` +
      `<feColorMatrix in="d${at}" type="matrix" values="${ONLY[at]}" result="c${at}"/>`,
  ).join("");
  return (
    `<feImage href="${lensMap(width, height, radius)}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="none" result="map"/>` +
    `${bend}<feBlend in="c0" in2="c1" mode="screen" result="c01"/><feBlend in="c01" in2="c2" mode="screen"/>`
  );
}

const PANES = '[data-island], [data-lens], [role="menu"], [role="dialog"]';
const PHONE_PANES = "[data-island], [data-lens]";
/** Larger panes keep the plain blur: bending costs by the area. */
const LARGEST = 420_000;
const LARGEST_PHONE = 40_000;

interface Pane {
  filter: SVGFilterElement;
  size: string;
}

/** The element of a window that carries its glass: the window itself or the first box inside it. */
function glassOf(node: HTMLElement): HTMLElement | null {
  let at: HTMLElement | null = node;
  for (let deep = 0; at && deep < 3; deep += 1) {
    if (at.dataset.lensed || getComputedStyle(at).backdropFilter !== "none") return at;
    at = at.firstElementChild as HTMLElement | null;
  }
  return null;
}

let made = 0;

/** Gives every pane of glass on the page a lens of its own shape and size, until the returned function is called. */
export function watchLenses(root: SVGSVGElement, phone: boolean): () => void {
  const panes = new Map<HTMLElement, Pane>();
  let timer = 0;

  const clear = (node: HTMLElement) => {
    panes.get(node)?.filter.remove();
    panes.delete(node);
    sizes.unobserve(node);
    delete node.dataset.lensed;
    node.style.removeProperty("--beta-lens");
  };
  const fit = (node: HTMLElement, pane: Pane) => {
    const width = node.offsetWidth;
    const height = node.offsetHeight;
    const area = width * height;
    if (area === 0) return;
    const radius = Math.round(Math.min(parseFloat(getComputedStyle(node).borderTopLeftRadius) || 0, width / 2, height / 2));
    const size = `${width}x${height}x${radius}`;
    if (pane.size === size) return;
    pane.size = size;
    if (area > (phone ? LARGEST_PHONE : LARGEST)) {
      delete node.dataset.lensed;
      return;
    }
    pane.filter.innerHTML = filterMarkup(width, height, radius);
    node.style.setProperty("--beta-lens", `url("#${pane.filter.id}")`);
    node.dataset.lensed = node.matches('[role="menu"], [role="dialog"], [role="dialog"] *') ? "window" : "bar";
  };
  const scan = () => {
    timer = 0;
    for (const node of panes.keys()) if (!node.isConnected) clear(node);
    for (const found of document.querySelectorAll<HTMLElement>(phone ? PHONE_PANES : PANES)) {
      const node = glassOf(found);
      if (!node) continue;
      let pane = panes.get(node);
      if (!pane) {
        const filter = document.createElementNS("http://www.w3.org/2000/svg", "filter");
        filter.id = `beta-lens-${(made += 1)}`;
        for (const [name, value] of Object.entries({ x: "0", y: "0", width: "1", height: "1", "color-interpolation-filters": "sRGB" })) filter.setAttribute(name, value);
        root.append(filter);
        pane = { filter, size: "" };
        panes.set(node, pane);
        sizes.observe(node);
      }
      fit(node, pane);
    }
  };
  const soon = () => {
    timer ||= window.setTimeout(scan, 60);
  };
  // a pane that is still growing is fitted once it has stopped
  let settle = 0;
  const sizes = new ResizeObserver(() => {
    window.clearTimeout(settle);
    settle = window.setTimeout(scan, 90);
  });
  const nodes = new MutationObserver(soon);
  nodes.observe(document.body, { childList: true, subtree: true });
  scan();
  return () => {
    nodes.disconnect();
    sizes.disconnect();
    window.clearTimeout(timer);
    window.clearTimeout(settle);
    for (const node of [...panes.keys()]) clear(node);
  };
}
