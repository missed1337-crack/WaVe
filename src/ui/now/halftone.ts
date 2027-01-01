// A bar made of halftone dots: filled up to a share of its width, foaming at the edge, moved by the music.

export interface DotBar {
  width: number;
  height: number;
  /** Side of the cell one dot lies in. */
  cell: number;
  /** 0-1, how much of the bar is behind. */
  share: number;
  time: number;
  bass: number;
  kick: number;
}

/** Dots of one brightness, as x, y and radius after each other; the faintest first. */
export type Layers = number[][];

const TAU = Math.PI * 2;
/** The light gathers towards the edge over this distance. */
const RISE_PX = 110;
/** And melts away past it over this one, so that no border is ever seen. */
const MELT_PX = 84;
const LEVELS = 12;
const FAINT = 0.1;
const BODY = 0.3;
const PEAK = 0.84;

const smooth = (value: number): number => {
  const at = Math.min(1, Math.max(0, value));
  return at * at * (3 - 2 * at);
};

const hash = (x: number, y: number): number => {
  const wide = Math.sin(x * 41.3 + y * 289.1) * 43758.5453;
  return wide - Math.floor(wide);
};

/** Where every dot stands now and how large it is. */
export function dotsOf({ width, height, cell, share, time, bass, kick }: DotBar): Layers {
  const layers: Layers = Array.from({ length: LEVELS }, () => []);
  const across = Math.ceil(width / cell);
  const down = Math.max(1, Math.floor(height / cell));
  const top = (height - down * cell) / 2;
  const edge = Math.min(1, Math.max(0, share)) * width;
  for (let row = 0; row < down; row += 1) {
    const middle = 1 - Math.abs((row + 0.5) / down - 0.5) * 1.3;
    const ragged = (Math.sin(row * 1.7 + time * 2.3) + Math.sin(row * 0.6 - time * 1.4)) * (4 + bass * 9);
    for (let column = 0; column < across; column += 1) {
      const lot = hash(column, row);
      const x = (column + 0.5) * cell;
      const inside = edge + ragged - x;
      const swell = 0.5 + 0.5 * Math.sin(x * 0.021 - time * 3.1 + row * 0.55 + lot * 1.4);
      const near = smooth(1 - (inside - 12) / RISE_PX);
      // every dot melts at a moment of its own, some run ahead
      const left = share > 0 ? smooth(1 - (12 - inside) / (MELT_PX * (0.55 + lot * 0.7 + bass * 0.4))) : 0;
      const size = 0.09 + left * (0.11 + swell * (0.08 + bass * 0.2) + near * (0.17 + kick * 0.16));
      const alpha = FAINT + left * (BODY - FAINT + near * (PEAK - BODY));
      const layer = Math.round(((alpha - FAINT) / (PEAK - FAINT)) * (LEVELS - 1));
      const radius = size * cell * (0.6 + 0.4 * middle);
      if (radius < 0.3) continue;
      const lift = left * Math.sin(time * 2.2 + column * 0.31) * kick * 1.6;
      layers[layer].push(x, top + (row + 0.5) * cell + lift, radius);
    }
  }
  return layers;
}

export function drawDots(context: CanvasRenderingContext2D, bar: DotBar, colours: { ink: string; song: string }): void {
  context.clearRect(0, 0, bar.width, bar.height);
  dotsOf(bar).forEach((dots, layer) => {
    if (dots.length === 0) return;
    context.globalAlpha = FAINT + (layer / (LEVELS - 1)) * (PEAK - FAINT);
    context.fillStyle = layer === 0 ? colours.ink : colours.song;
    context.beginPath();
    for (let at = 0; at < dots.length; at += 3) {
      context.moveTo(dots[at] + dots[at + 2], dots[at + 1]);
      context.arc(dots[at], dots[at + 1], dots[at + 2], 0, TAU);
    }
    context.fill();
  });
  context.globalAlpha = 1;
}
