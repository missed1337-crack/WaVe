// Pictures of the genres. Each is a formula: how large the dot is at a place of the tile at a moment.

/** x goes from 0 at the left to the width in heights, y from 0 at the top to 1. */
type Light = (x: number, y: number, time: number, wide: number) => number;

export interface Genre {
  id: string;
  /** A well-known name of the genre: its radio is the music of the tile. */
  query: string;
  tone: string;
  /** The moment the picture stands still at. */
  start: number;
  light: Light;
}

const { sin, cos, abs, hypot, max, min, floor, atan2, exp, PI } = Math;
const soft = (from: number, to: number, value: number): number => {
  const share = min(1, max(0, (value - from) / (to - from)));
  return share * share * (3 - 2 * share);
};
const lot = (value: number): number => {
  const wide = sin(value * 127.1) * 43758.5453;
  return wide - floor(wide);
};

export const GENRE_LIST: readonly Genre[] = [
  {
    id: "pop",
    query: "The Weeknd",
    tone: "#ff8fb8",
    start: 1,
    light: (x, y, time, wide) =>
      [0, 1, 2, 3].reduce((most, ball) => max(most, 1 - hypot(x - wide * (0.46 + ball * 0.16), y - 0.48 - 0.26 * sin(time * 1.6 + ball * 1.9)) * 3), 0),
  },
  {
    id: "hiphop",
    query: "Kendrick Lamar",
    tone: "#ffb35c",
    start: 0,
    light: (x, y, time, wide) => {
      const far = hypot(x - wide + 0.62, y - 0.52);
      const turn = atan2(y - 0.52, x - wide + 0.62) + time * 2;
      return far > 0.56 ? 0 : far < 0.1 ? 1 : (0.35 + 0.45 * abs(sin(far * 46))) * (0.45 + 0.55 * abs(cos(turn)));
    },
  },
  {
    id: "rock",
    query: "Queen",
    tone: "#ff6b5e",
    start: 2,
    light: (x, y, time, wide) => soft(0.2, 0.9, x / wide) * soft(0.24, 0.04, abs(y - 0.5 - (abs(((x * 3.1 + time * 0.9) % 1) - 0.5) * 2 - 0.5) * 0.74)),
  },
  {
    id: "electronic",
    query: "Daft Punk",
    tone: "#78d7ff",
    start: 3,
    light: (x, y, time, wide) => {
      const bar = floor(x * 9);
      const top = 0.18 + 0.66 * abs(sin(time * 2.4 + bar * 1.7) * cos(time * 1.1 + bar * 0.6));
      return (x * 9) % 1 > 0.74 ? 0 : 1 - y < top * soft(0.05, 0.7, x / wide) ? 0.86 : 0.05;
    },
  },
  {
    id: "phonk",
    query: "Kordhell",
    tone: "#c08bff",
    start: 1,
    light: (x, y, time, wide) => {
      const loud = 0.42 * abs(sin(x * 7.3 + time * 3) * sin(x * 2.1 - time * 1.3)) * soft(0.1, 0.6, x / wide);
      return abs(y - 0.5) < loud ? 1 - abs(y - 0.5) / (loud + 0.05) + 0.25 : 0.04;
    },
  },
  {
    id: "metal",
    query: "Metallica",
    tone: "#d9dde6",
    start: 4,
    light: (x, y, time, wide) => {
      const bolt = wide * 0.72 + (abs(((y * 2.6 + 0.2) % 1) - 0.5) - 0.25) * 1.1 - (y - 0.5) * 0.5;
      return exp(-abs(x - bolt) * (11 - 3 * sin(time * 9))) + 0.14 * lot(floor(time * 8) + floor(y * 12));
    },
  },
  {
    id: "indie",
    query: "Tame Impala",
    tone: "#ffd36b",
    start: 0,
    light: (x, y, time, wide) => {
      const hill = 0.72 + 0.13 * sin(x * 2.6 + 0.6) + 0.05 * sin(x * 6 + time * 0.5);
      if (y > hill) return 0.2 + 0.16 * sin((y - hill) * 40 - time * 2);
      return soft(0.31, 0.27, hypot(x - wide * 0.7, y - 0.46 - 0.05 * sin(time)));
    },
  },
  {
    id: "rnb",
    query: "Frank Ocean",
    tone: "#ff7fa0",
    start: 0,
    light: (x, y, time, wide) => {
      const size = 0.34 + 0.035 * sin(time * 5);
      const across = (x - wide + 0.62) / size;
      const up = (0.46 - y) / size + 0.1;
      const inside = (across * across + up * up - 1) ** 3 - across * across * up ** 3;
      return inside < 0 ? min(1, 0.5 + -inside * 0.8) : 0.03;
    },
  },
  {
    id: "jazz",
    query: "Miles Davis",
    tone: "#7fe0c0",
    start: 1,
    light: (x, y, time, wide) =>
      [0, 1, 2].reduce(
        (most, line) =>
          max(most, soft(0.09, 0, abs(y - 0.5 - 0.27 * sin(x * (1.7 + line * 0.5) + time * (0.8 + line * 0.3) + line * 1.4))) * (1 - line * 0.26)),
        0,
      ) * soft(0.12, 0.6, x / wide),
  },
  {
    id: "lofi",
    query: "Nujabes",
    tone: "#a9b8ff",
    start: 0,
    light: (x, y, time, wide) => {
      const far = hypot(x - wide * 0.7, y - 0.55);
      return far > 0.42 ? 0.03 : y < 0.5 ? 0.86 : sin((y - 0.5) * (62 - y * 26) - time * 1.6) > 0 ? 0.8 : 0.04;
    },
  },
  {
    id: "dnb",
    query: "Pendulum",
    tone: "#9dff8a",
    start: 2,
    light: (x, y, time, wide) => {
      const row = floor(y * 7);
      const run = (x * 1.4 + time * (0.9 + lot(row) * 1.6) + lot(row + 5) * 3) % 1;
      return run * run * soft(0.1, 0.55, x / wide);
    },
  },
  {
    id: "russian",
    query: "Звери",
    tone: "#ff9d9d",
    start: 0,
    light: (x, y, time, wide) => {
      const across = x - wide * 0.72;
      const down = y - 0.53;
      const sector = (2 * PI) / 5;
      const turn = abs(((((atan2(down, across) + PI / 2 + time * 0.5) % sector) + sector * 1.5) % sector) - sector / 2);
      const far = hypot(across, down);
      const size = 0.44;
      const inner = 0.21;
      const deep = (inner * cos(PI / 5) - size) * far * sin(turn) - inner * sin(PI / 5) * (far * cos(turn) - size);
      return deep > 0 ? 0.55 + deep * 6 : 0.04;
    },
  },
];

const CELL = 7;
const TAU = PI * 2;

export function drawPattern(context: CanvasRenderingContext2D, genre: Genre, { width, height, time }: { width: number; height: number; time: number }): void {
  context.clearRect(0, 0, width, height);
  context.fillStyle = genre.tone;
  context.beginPath();
  for (let y = CELL / 2; y < height; y += CELL) {
    for (let x = CELL / 2; x < width; x += CELL) {
      const radius = min(1, max(0.1, genre.light(x / height, y / height, time, width / height))) * CELL * 0.46;
      context.moveTo(x + radius, y);
      context.arc(x, y, radius, 0, TAU);
    }
  }
  context.fill();
}
