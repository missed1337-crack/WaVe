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

/** Dots of one brightness, as x, y and radius after each other. */
export type Layers = [faint: number[], usual: number[], bright: number[]];

const TAU = Math.PI * 2;
const FOAM_PX = 54;

const hash = (x: number, y: number): number => {
  const wide = Math.sin(x * 41.3 + y * 289.1) * 43758.5453;
  return wide - Math.floor(wide);
};

/** Where every dot stands now and how large it is. */
export function dotsOf({ width, height, cell, share, time, bass, kick }: DotBar): Layers {
  const layers: Layers = [[], [], []];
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
      let size: number;
      let layer: 0 | 1 | 2;
      if (inside > 0) {
        const near = Math.exp(-inside / FOAM_PX);
        const swell = 0.5 + 0.5 * Math.sin(x * 0.021 - time * 3.1 + row * 0.55 + lot * 1.4);
        size = 0.2 + swell * (0.08 + bass * 0.2) + near * (0.2 + kick * 0.16);
        layer = near > 0.34 ? 2 : 1;
      } else if (share > 0 && inside > -FOAM_PX * (0.7 + bass) && lot > 0.62 - bass * 0.2) {
        // some have run ahead of the edge
        size = 0.36 * (1 + inside / (FOAM_PX * (0.7 + bass)));
        layer = 1;
      } else {
        size = 0.09;
        layer = 0;
      }
      const radius = size * cell * (0.6 + 0.4 * middle);
      if (radius < 0.3) continue;
      const lift = inside > 0 ? Math.sin(time * 2.2 + column * 0.31) * kick * 1.6 : 0;
      layers[layer].push(x, top + (row + 0.5) * cell + lift, radius);
    }
  }
  return layers;
}

const ALPHA = [0.1, 0.34, 0.86] as const;

export function drawDots(context: CanvasRenderingContext2D, bar: DotBar, colours: { ink: string; song: string }): void {
  context.clearRect(0, 0, bar.width, bar.height);
  dotsOf(bar).forEach((dots, layer) => {
    context.globalAlpha = ALPHA[layer];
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
