import { cut, pace, type Point } from "./shards";

const CRACK_MS = 190;
/** The shards have left the middle by then. */
const ROOM_MS = 300;
const LIFE_S = 1.5;
const GRAVITY = 1700;
const DUST = 110;
const RAYS = 11;
const ICON_WAIT_MS = 80;

interface Piece {
  path: Path2D;
  home: Point;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** How fast it comes towards the eye. */
  near: number;
  turn: number;
  spin: number;
  flip: number;
  tumble: number;
}

export interface Breaking {
  /** The pane bursts now. */
  onBurst?(): void;
  /** There is room for what stands in its place. */
  onRoom(): void;
}

const between = (low: number, high: number): number => low + Math.random() * (high - low);

/** Breaks an element into small shards that fly over the whole window. */
export async function shatter(element: HTMLElement, hit: { x: number; y: number }, { onBurst, onRoom }: Breaking): Promise<void> {
  const box = element.getBoundingClientRect();
  const sharp = Math.min(2, window.devicePixelRatio || 1);
  const pane = await photograph(element, box, sharp);
  const sheet = document.createElement("canvas");
  sheet.width = Math.round(innerWidth * sharp);
  sheet.height = Math.round(innerHeight * sharp);
  sheet.style.cssText = "position:fixed;inset:0;z-index:2147483000;width:100%;height:100%;pointer-events:none";
  sheet.setAttribute("aria-hidden", "true");
  const context = sheet.getContext("2d");
  const front = pane && context?.createPattern(pane, "no-repeat");
  if (!context || !pane || !front) return onRoom();
  document.body.append(sheet);
  element.style.visibility = "hidden";

  const at = { x: Math.min(box.width, Math.max(0, hit.x - box.left)), y: Math.min(box.height, Math.max(0, hit.y - box.top)) };
  const pieces = cut(box.width, box.height).map(({ x, y, corners }) => thrown(x, y, corners, at));
  const dust = Array.from({ length: DUST }, () => {
    const way = Math.random() * Math.PI * 2;
    const force = between(60, 900);
    return { x: at.x, y: at.y, vx: Math.cos(way) * force, vy: Math.sin(way) * force, size: between(0.6, 1.9) };
  });
  const rays = crackLines(at, box);

  /** Draws in pixels of the page from a point of the pane. */
  const from = (x: number, y: number) => context.setTransform(sharp, 0, 0, sharp, (box.left + x) * sharp, (box.top + y) * sharp);

  const crack = (part: number) => {
    const shiver = part * 1.6;
    context.save();
    from(between(-shiver, shiver), between(-shiver, shiver));
    context.drawImage(pane, 0, 0, box.width, box.height);
    context.beginPath();
    context.rect(0, 0, box.width, box.height);
    context.clip();
    context.lineWidth = 1.1;
    context.strokeStyle = "rgb(255 255 255 / 82%)";
    context.stroke(reached(rays, 1 - (1 - part) ** 3));
    context.restore();
  };

  const flash = (part: number) => {
    from(at.x, at.y);
    const light = context.createRadialGradient(0, 0, 0, 0, 0, 40 + part * 220);
    light.addColorStop(0, `rgb(255 255 255 / ${0.9 * (1 - part)})`);
    light.addColorStop(1, "rgb(255 255 255 / 0%)");
    context.fillStyle = light;
    context.fillRect(-300, -300, 600, 600);
  };

  const fly = (time: number, passed: number, seen: number) => {
    for (const piece of pieces) {
      piece.vx *= 1 - 0.7 * time;
      piece.vy += GRAVITY * time;
      piece.x += piece.vx * time;
      piece.y += piece.vy * time;
      piece.turn += piece.spin * time;
      piece.flip += piece.tumble * time;
      const size = Math.max(0.2, 1 + piece.near * passed * 1.6);
      const face = Math.cos(piece.flip);
      from(piece.x, piece.y);
      context.rotate(piece.turn);
      context.scale(size, size * (Math.abs(face) < 0.06 ? 0.06 : face));
      context.globalAlpha = seen * Math.min(1, Math.max(0, 3.4 - size));
      front.setTransform(new DOMMatrix([1 / sharp, 0, 0, 1 / sharp, -piece.home[0], -piece.home[1]]));
      context.fillStyle = front;
      context.fill(piece.path);
      // the light runs over a shard at the moment it is turned towards it
      const glint = Math.max(0, Math.cos(piece.flip * 2 - 0.9)) ** 14;
      context.fillStyle = `rgb(255 255 255 / ${0.08 + glint * 0.85})`;
      context.fill(piece.path);
      context.lineWidth = 0.7;
      context.strokeStyle = "rgb(255 255 255 / 50%)";
      context.stroke(piece.path);
    }
    from(0, 0);
    context.fillStyle = "#fff";
    context.globalAlpha = seen * 0.8;
    for (const grain of dust) {
      grain.vx *= 1 - 2.2 * time;
      grain.vy = grain.vy * (1 - 2.2 * time) + 260 * time;
      grain.x += grain.vx * time;
      grain.y += grain.vy * time;
      context.beginPath();
      context.arc(grain.x, grain.y, grain.size, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  };

  const start = performance.now();
  let last = start;
  let passed = 0;
  let burst = false;
  let room = false;
  const draw = (now: number): void => {
    const step = Math.min(0.05, Math.max(0, now - last) / 1000);
    last = now;
    context.resetTransform();
    context.clearRect(0, 0, sheet.width, sheet.height);
    const flying = now - start - CRACK_MS;
    if (flying < 0) crack(Math.max(0, 1 + flying / CRACK_MS));
    else {
      if (!burst) onBurst?.();
      burst = true;
      if (!room && flying > ROOM_MS) {
        room = true;
        onRoom();
      }
      const time = step * pace(flying);
      passed += time;
      if (passed > LIFE_S) return sheet.remove();
      if (flying < 160) flash(flying / 160);
      fly(time, passed, Math.min(1, (LIFE_S - passed) / (LIFE_S * 0.3)));
    }
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}

/** A shard with the speed the blow gives it: the nearer to the finger, the faster. */
function thrown(x: number, y: number, corners: readonly Point[], at: { x: number; y: number }): Piece {
  const path = new Path2D();
  corners.forEach(([left, top], index) => (index ? path.lineTo(left, top) : path.moveTo(left, top)));
  path.closePath();
  const away = Math.hypot(x - at.x, y - at.y) || 1;
  const way = Math.atan2(y - at.y, x - at.x) + between(-0.5, 0.5);
  const force = between(190, 620) + 26000 / (away + 46);
  return {
    path,
    home: [x, y],
    x,
    y,
    vx: Math.cos(way) * force,
    vy: Math.sin(way) * force - between(60, 420),
    near: Math.random() < 0.16 ? between(1.2, 3) : between(-0.3, 0.6),
    turn: 0,
    spin: between(-9, 9),
    flip: 0,
    tumble: between(-13, 13),
  };
}

/** Crooked lines from under the finger to beyond the edge of the pane. */
function crackLines(at: { x: number; y: number }, { width, height }: DOMRect): Point[][] {
  const reach = Math.hypot(width, height);
  return Array.from({ length: RAYS }, (_, index) => {
    let way = ((index + between(-0.3, 0.3)) / RAYS) * Math.PI * 2;
    let [x, y] = [at.x, at.y];
    const line: Point[] = [[x, y]];
    for (let run = 0; run < reach;) {
      const step = between(8, 26);
      run += step;
      way += between(-0.42, 0.42);
      x += Math.cos(way) * step;
      y += Math.sin(way) * step;
      line.push([x, y]);
    }
    return line;
  });
}

function reached(lines: readonly Point[][], part: number): Path2D {
  const path = new Path2D();
  for (const line of lines) {
    line.slice(0, 1 + Math.ceil(part * (line.length - 1))).forEach(([x, y], index) => (index ? path.lineTo(x, y) : path.moveTo(x, y)));
  }
  return path;
}

/** A picture of a plain element: its ground, its icons and its words. Nothing else can be read from the page. */
async function photograph(element: HTMLElement, box: DOMRect, sharp: number): Promise<HTMLCanvasElement | null> {
  const pane = document.createElement("canvas");
  pane.width = Math.ceil(box.width * sharp);
  pane.height = Math.ceil(box.height * sharp);
  const context = pane.getContext("2d");
  if (!context) return null;
  context.scale(sharp, sharp);
  const style = getComputedStyle(element);
  context.beginPath();
  context.roundRect(0, 0, box.width, box.height, parseFloat(style.borderTopLeftRadius) || 0);
  context.clip();
  context.fillStyle = style.backgroundColor;
  context.fillRect(0, 0, box.width, box.height);
  const shine = context.createLinearGradient(0, 0, box.width * 0.5, box.height);
  shine.addColorStop(0, "rgb(255 255 255 / 26%)");
  shine.addColorStop(0.5, "rgb(255 255 255 / 7%)");
  shine.addColorStop(1, "rgb(255 255 255 / 13%)");
  context.fillStyle = shine;
  context.fillRect(0, 0, box.width, box.height);

  await Promise.all(
    [...element.querySelectorAll("svg")].map(async (icon) => {
      const place = icon.getBoundingClientRect();
      const copy = icon.cloneNode(true) as SVGElement;
      copy.style.color = getComputedStyle(icon).color;
      const image = new Image();
      image.src = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
      await Promise.race([image.decode().catch(() => undefined), new Promise((done) => setTimeout(done, ICON_WAIT_MS))]);
      if (image.complete && image.naturalWidth) context.drawImage(image, place.left - box.left, place.top - box.top, place.width, place.height);
    }),
  );

  const words = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = words.nextNode(); node; node = words.nextNode()) {
    const text = node.textContent?.trim();
    if (!text || !node.parentElement) continue;
    range.selectNodeContents(node);
    const place = range.getBoundingClientRect();
    const ink = getComputedStyle(node.parentElement);
    context.font = `${ink.fontWeight} ${ink.fontSize} ${ink.fontFamily}`;
    context.letterSpacing = ink.letterSpacing === "normal" ? "0px" : ink.letterSpacing;
    context.fillStyle = ink.color;
    const { fontBoundingBoxAscent: above, fontBoundingBoxDescent: below } = context.measureText(text);
    context.fillText(text, place.left - box.left, place.top - box.top + (place.height - above - below) / 2 + above);
  }
  return pane;
}
