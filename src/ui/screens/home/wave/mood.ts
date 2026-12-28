// How hard the music is, from calm to furious, and the colour that says so.

export type Rgb = [number, number, number];

/** How loud the sound is on average: a quiet piano is near the first number, phonk near the second. */
const CALM = 0.08;
const FURIOUS = 0.45;
const SETTLE_S = 3;
/** The first moments of a song decide quickly, so its colour does not come from the song before. */
const HURRY_S = 0.7;
const COLOUR_S = 1.2;
const SILENCE = 0.004;

const STYLE_FORCE: Record<string, number> = {
  phonk: 1,
  metal: 1,
  rock: 0.78,
  "drum and bass": 0.8,
  techno: 0.68,
  trap: 0.66,
  "hip-hop": 0.5,
  electronic: 0.52,
  house: 0.48,
  "cloud-rap": 0.42,
  pop: 0.4,
  indie: 0.32,
  "r&b": 0.26,
  jazz: 0.16,
  "lo-fi": 0.1,
  ambient: 0,
};
/** Words in a title say more about one song than the usual style of its artist. */
const TITLE_FORCE: [RegExp, number][] = [
  [/phonk|фонк|hardstyle|metalcore|deathcore|hardcore|хардкор|дэткор|\bmetal\b|метал+(?![а-яё])/iu, 1],
  [/\bhard rock\b|\bpunk\b|панк|drum ?(and|&|n) ?bass|\bdnb\b/iu, 0.85],
  [/ambient|эмбиент|\bsleep|\bpiano\b|пианино|acoustic|акустик|lo-?fi\b|лоу-?фай|lullaby|колыбельн|\bcalm\b|relax/iu, 0.05],
];

const unit = (value: number): number => Math.min(1, Math.max(0, value));

export interface MoodHint {
  force: number;
  /** How much it counts against the sound itself. */
  trust: number;
}

export function moodHint(title: string, styles: string[]): MoodHint | null {
  const named = TITLE_FORCE.find(([words]) => words.test(title));
  if (named) return { force: named[1], trust: 0.7 };
  const known = styles.flatMap((style) => STYLE_FORCE[style] ?? []);
  if (!known.length) return null;
  return { force: known.reduce((sum, force) => sum + force, 0) / known.length, trust: 0.55 };
}

export function createMood() {
  let heard = 0;
  let level = 0;
  let latest: number | null = null;
  let hint: MoodHint | null = null;
  const mood = {
    /** 0 is calm, 1 is furious. */
    now: 0,
    /** False until something of the song was heard. */
    known: false,
    next(): void {
      heard = 0;
      latest = null;
      hint = null;
    },
    hint(value: MoodHint | null): void {
      hint = value;
    },
    /** `gain` is what the player itself did to the sound, so that turning it down does not calm the song. */
    hear(wave: ArrayLike<number>, gain = 1): void {
      if (gain < 0.01) return;
      let sum = 0;
      for (let at = 0; at < wave.length; at += 1) sum += wave[at] * wave[at];
      const loud = Math.sqrt(sum / Math.max(1, wave.length)) / gain;
      latest = loud < SILENCE ? null : loud;
    },
    step(seconds: number): void {
      if (latest !== null) {
        const settle = heard < 2 ? HURRY_S : SETTLE_S;
        level = heard === 0 ? latest : level + (latest - level) * Math.min(1, seconds / settle);
        heard += seconds;
      }
      if (!heard && !hint) return;
      const sound = unit((level - CALM) / (FURIOUS - CALM));
      const goal = !heard ? hint!.force : hint ? hint.force * hint.trust + sound * (1 - hint.trust) : sound;
      mood.now = mood.known ? mood.now + (goal - mood.now) * Math.min(1, seconds / COLOUR_S) : goal;
      mood.known = true;
    },
  };
  return mood;
}

type Stop = [at: number, colour: Rgb];
/** Soft green, blue, violet, dark red, black blood. */
const ON_DARK: Stop[] = [
  [0, [84, 214, 178]],
  [0.26, [86, 168, 245]],
  [0.5, [150, 116, 245]],
  [0.7, [200, 22, 46]],
  [0.85, [150, 4, 20]],
  [1, [112, 0, 11]],
];
const ON_LIGHT: Stop[] = [
  [0, [18, 146, 112]],
  [0.26, [34, 112, 200]],
  [0.5, [104, 66, 208]],
  [0.7, [164, 14, 36]],
  [0.85, [120, 0, 14]],
  [1, [84, 0, 8]],
];
const BLOOD_DARK: Rgb = [26, 0, 3];
const BLACK_BLOOD: Rgb = [14, 0, 2];

export const mix = (from: Rgb, to: Rgb, share: number): Rgb =>
  [0, 1, 2].map((part) => Math.round(from[part] + (to[part] - from[part]) * unit(share))) as Rgb;
export const css = ([red, green, blue]: Rgb): string => `rgb(${red}, ${green}, ${blue})`;

/** The colour of the wave's heart, and of its far edges, which turn almost black in the hardest music. */
export function moodColour(mood: number, light: boolean): { heart: Rgb; edge: Rgb } {
  const stops = light ? ON_LIGHT : ON_DARK;
  const next = Math.max(1, stops.findIndex(([at]) => at >= unit(mood)));
  const [from, start] = stops[next - 1];
  const [to, end] = stops[next];
  const heart = mix(start, end, (unit(mood) - from) / (to - from));
  return { heart, edge: mix(heart, light ? BLACK_BLOOD : BLOOD_DARK, (mood - 0.62) / 0.26) };
}
