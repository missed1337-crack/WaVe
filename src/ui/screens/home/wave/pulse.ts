// Turns the spectrum into what the ribbon moves by. Loud songs keep the raw bands near the top all the time, so each
// range is measured against its own recent quiet and loud moments: what counts is the change, not the volume.

export interface Pulse {
  /** 0-1, the low notes right now. */
  beat: number;
  /** 0-1, voice and instruments. */
  mid: number;
  /** 0-1, cymbals and hiss. */
  high: number;
  /** 0-1, jumps with a hit and falls off quickly. */
  kick: number;
}

const RANGES = { beat: [0, 13], mid: [16, 32], high: [34, 46] } as const;
type Range = keyof typeof RANGES;
const NAMES = Object.keys(RANGES) as Range[];

const MIN_SPAN = 0.12;
const SILENCE = 0.04;
const RELAX_PER_S = 0.09;
const RISE_PER_S = 26;
const FALL_PER_S = 11;
const KICK_FALL_PER_S = 5.5;
const KICK_FROM = 0.05;
/** Below this the ear hears the drum and the bass. */
const BASS_HZ = 140;
const PUNCH_RELAX_PER_S = 0.35;
const PUNCH_FROM = 0.09;

const unit = (value: number): number => Math.min(1, Math.max(0, value));

/** 0-1, how loud the lowest notes of the latest piece of sound are. */
export function bassOf(wave: ArrayLike<number>, sampleRate: number): number {
  const follow = 1 - Math.exp((-2 * Math.PI * BASS_HZ) / sampleRate);
  // the newest half: the older one was seen by the frame before
  const from = Math.floor(wave.length / 2);
  let once = 0;
  let twice = 0;
  let sum = 0;
  for (let at = from; at < wave.length; at += 1) {
    once += (wave[at] - once) * follow;
    twice += (once - twice) * follow;
    sum += twice * twice;
  }
  return Math.min(1, Math.sqrt(sum / Math.max(1, wave.length - from)) * 2.2);
}

export function createPulse() {
  const now: Pulse = { beat: 0, mid: 0, high: 0, kick: 0 };
  const raw = { beat: 0, mid: 0, high: 0 };
  const before = { beat: 0, mid: 0, high: 0 };
  const floor = { beat: 1, mid: 1, high: 1 };
  const top = { beat: 0, mid: 0, high: 0 };
  // the spectrum is smoothed over many frames; the wave itself shows a drum the moment it lands
  const punch = { raw: 0, before: 0, floor: 1, top: 0, heard: false };

  return {
    now,
    hear(bands: ArrayLike<number>, wave?: ArrayLike<number>, sampleRate = 48_000): void {
      if (wave?.length) {
        punch.raw = bassOf(wave, sampleRate);
        punch.heard = true;
      }
      for (const name of NAMES) {
        const [from, to] = RANGES[name];
        let sum = 0;
        for (let band = from; band < to; band += 1) sum += bands[band] ?? 0;
        raw[name] = sum / (to - from);
      }
    },
    step(seconds: number): void {
      for (const name of NAMES) {
        const level = raw[name];
        floor[name] = Math.min(level, floor[name] + RELAX_PER_S * seconds);
        top[name] = Math.max(level, top[name] - RELAX_PER_S * seconds);
        const span = Math.max(MIN_SPAN, top[name] - floor[name]);
        // some of the plain loudness stays in, so a steady note does not read as silence
        const goal = level < SILENCE ? 0 : unit(0.75 * ((level - floor[name]) / span) + 0.35 * level);
        now[name] += (goal - now[name]) * Math.min(1, seconds * (goal > now[name] ? RISE_PER_S : FALL_PER_S));
      }
      const jump = (raw.beat - before.beat) / Math.max(MIN_SPAN, top.beat - floor.beat);
      let hit = jump > KICK_FROM ? unit(jump * 2.4) : 0;
      if (punch.heard) {
        punch.floor = Math.min(punch.raw, punch.floor + PUNCH_RELAX_PER_S * seconds);
        punch.top = Math.max(punch.raw, punch.top - PUNCH_RELAX_PER_S * seconds);
        const span = Math.max(0.05, punch.top - punch.floor);
        const rise = (punch.raw - punch.before) / span;
        if (punch.raw > 0.02 && rise > PUNCH_FROM) hit = Math.max(hit, unit(rise * 1.9));
        const low = punch.raw < 0.01 ? 0 : unit((punch.raw - punch.floor) / span);
        // the drum itself lifts the ribbon at once, the spectrum keeps it there
        now.beat = Math.max(now.beat, low ** 1.7 * 0.95);
        punch.before = punch.raw;
      }
      now.kick = Math.max(now.kick * Math.exp(-KICK_FALL_PER_S * seconds), hit);
      Object.assign(before, raw);
    },
  };
}
