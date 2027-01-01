/** About how wide the widest word of a title is, in ems of the title's wide bold letters. */
export function widestWord(title: string): number {
  return Math.max(1, ...title.split(/[\s-]+/).map(width));
}

const width = (word: string): number =>
  [...word].reduce((sum, letter) => sum + (NARROW.test(letter) ? 0.4 : WIDE.test(letter) ? 1.05 : letter === letter.toLowerCase() ? 0.64 : 0.84), 0);

const NARROW = /[ilIjtf1.,:;!'()|]/;
const WIDE = /[mwMWжшщюфыЖШЩЮФЫ]/;
