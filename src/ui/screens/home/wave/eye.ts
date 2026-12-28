// Two flowing halftone ribbons share the theme colour and react to bass.

const CELL_PX = 5.5;
const LEVELS = 7;
const TAU = Math.PI * 2;

export interface EyeFrame {
  /** Seconds the picture has been moving. */
  time: number;
  /** Adds a second harmonic in discovery mode. */
  morph: number;
  /** 0-1, how loud the low notes are: the height and thickness of the ribbon. */
  beat: number;
  /** 0-1, voice and instruments: the second ribbon and the veil. */
  mid: number;
  /** 0-1, cymbals: a fine ripple. */
  high: number;
  /** 0-1, a hit that has just landed. */
  kick: number;
}

export interface Dots {
  count: number;
  x: Float32Array;
  y: Float32Array;
  r: Float32Array;
  a: Float32Array;
  fade: Float32Array;
}

const bell = (value: number, width: number): number => Math.exp(-(value * value) / (2 * width * width));
const smooth = (value: number): number => {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
};

/** Normalize the ribbon to the available canvas. */
export function layDots(width: number, height: number): Dots {
  const centreX = width * 0.5;
  const centreY = height * 0.5;
  const radiusX = Math.max(1, width * 0.5);
  const radiusY = Math.max(1, height * 0.5);
  const columns = Math.ceil(width / CELL_PX);
  const rows = Math.ceil(height / CELL_PX);
  const count = columns * rows;
  const dots: Dots = {
    count,
    x: new Float32Array(count),
    y: new Float32Array(count),
    r: new Float32Array(count),
    a: new Float32Array(count),
    fade: new Float32Array(count),
  };
  for (let index = 0; index < count; index += 1) {
    const x = ((index % columns) + 0.5) * CELL_PX;
    const y = (Math.floor(index / columns) + 0.5) * CELL_PX;
    dots.x[index] = x;
    dots.y[index] = y;
    const horizontal = (x - centreX) / radiusX;
    const vertical = (y - centreY) / radiusY;
    dots.r[index] = Math.hypot(horizontal, vertical);
    dots.a[index] = Math.atan2(vertical, horizontal);
    const edge = Math.min(x, width - x, y, height - y);
    dots.fade[index] = smooth((edge - 5) / Math.max(CELL_PX, height * 0.1));
  }
  return dots;
}

/** 0-1, the size of one dot. */
export function dotLevel(r: number, a: number, { time, morph, beat, mid, high, kick }: EyeFrame): number {
  const x = r * Math.cos(a);
  const y = r * Math.sin(a);
  const envelope = smooth(1 - x * x);
  const phase = x * (4.8 + morph * 1.5) - time;
  const swell = Math.sin(phase + 0.45 * Math.sin(time * 0.63)) * Math.min(0.66, 0.22 + beat * 0.38 + kick * 0.24);
  const ripple = 0.09 * high * Math.sin(x * 21 - time * 4.2) + 0.11 * mid * Math.sin(x * 11 + time * 2.3);
  const crest = envelope * (swell + ripple + 0.1 * Math.sin(phase * 2 + time * 0.6));
  const echo = envelope * ((0.22 + 0.34 * mid + 0.16 * kick) * Math.sin(phase + 2.3) - 0.1 * Math.cos(x * 8 + time) - ripple);
  const width = 0.042 + 0.044 * envelope + beat * 0.04 + kick * 0.065;
  const delta = y - crest;
  const thread = 0.5 + 0.5 * Math.cos(delta * 38 - time * 1.4);
  const veil = bell(delta, width * 2.5) * (0.13 + 0.24 * thread + 0.42 * kick);
  const light = (0.74 + 0.36 * kick) * bell(delta, width) + veil + (0.44 + 0.46 * mid) * bell(y - echo, width * 0.8);
  return Math.min(1, light * smooth((1 - Math.abs(x)) / 0.4));
}

export function drawEye(context: CanvasRenderingContext2D, dots: Dots, frame: EyeFrame, colour: string | CanvasGradient): void {
  const paths = Array.from({ length: LEVELS }, () => new Path2D());
  for (let index = 0; index < dots.count; index += 1) {
    const level = dotLevel(dots.r[index], dots.a[index], frame) * dots.fade[index];
    if (level < 0.03) continue;
    const radius = CELL_PX * 0.47 * Math.sqrt(level);
    const path = paths[Math.min(LEVELS - 1, Math.floor(level * LEVELS))];
    path.moveTo(dots.x[index] + radius, dots.y[index]);
    path.arc(dots.x[index], dots.y[index], radius, 0, TAU);
  }
  context.fillStyle = colour;
  paths.forEach((path, step) => {
    context.globalAlpha = 0.16 + (0.84 * (step + 0.5)) / LEVELS;
    context.fill(path);
  });
  context.globalAlpha = 1;
}
