export type Point = readonly [x: number, y: number];

export interface Shard {
  /** The middle of the shard on the pane. */
  x: number;
  y: number;
  /** Its corners around that middle. */
  corners: readonly [Point, Point, Point];
}

const MOST = 120;
const SMALLEST = 12;

/** Cuts a pane into small crooked triangles that together cover all of it. */
export function cut(width: number, height: number, random: () => number = Math.random): Shard[] {
  const cell = Math.max(SMALLEST, Math.sqrt((width * height) / MOST));
  const across = Math.max(1, Math.round(width / cell));
  const down = Math.max(1, Math.round(height / cell));
  const shift = (at: number, last: number) => (at === 0 || at === last ? 0 : (random() - 0.5) * 0.8);
  const knots = Array.from({ length: down + 1 }, (_, row) =>
    Array.from({ length: across + 1 }, (_, column): Point => [((column + shift(column, across)) * width) / across, ((row + shift(row, down)) * height) / down]),
  );
  const shards: Shard[] = [];
  for (let row = 0; row < down; row++) {
    for (let column = 0; column < across; column++) {
      const [a, b] = [knots[row][column], knots[row][column + 1]];
      const [d, c] = [knots[row + 1][column], knots[row + 1][column + 1]];
      const falling = clockwise(a, b, c) && clockwise(a, c, d);
      const rising = clockwise(a, b, d) && clockwise(b, c, d);
      shards.push(...(falling && (!rising || random() < 0.5) ? [shard(a, b, c), shard(a, c, d)] : [shard(a, b, d), shard(b, c, d)]));
    }
  }
  return shards;
}

/** A cell dented by its crooked corners can be cut along one diagonal only; the other would leave the pane. */
const clockwise = (a: Point, b: Point, c: Point): boolean => (b[0] - a[0]) * (c[1] - a[1]) > (c[0] - a[0]) * (b[1] - a[1]);

function shard(a: Point, b: Point, c: Point): Shard {
  const x = (a[0] + b[0] + c[0]) / 3;
  const y = (a[1] + b[1] + c[1]) / 3;
  const around = ([left, top]: Point): Point => [left - x, top - y];
  return { x, y, corners: [around(a), around(b), around(c)] };
}

/** How fast time goes for the shards: the blow is quick, then they hang in the air for a moment, then they fall. */
export function pace(ms: number): number {
  const between = (from: number, to: number) => {
    const part = Math.min(1, Math.max(0, (ms - from) / (to - from)));
    return part * part * (3 - 2 * part);
  };
  return 1.5 - 1.36 * between(60, 170) + 1.1 * between(430, 820);
}
