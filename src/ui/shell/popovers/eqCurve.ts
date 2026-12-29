const STEPS = 12;

/** Where a band stands across the panel, 0 to 1: even columns, the same in both views. */
export const bandX = (index: number, count: number): number => (index + 0.5) / count;

/**
 * A smooth line through the very values that are set: between two bands it never rises above the higher one or sinks
 * below the lower one (monotone cubic, Fritsch and Carlson). Level before the first band and after the last.
 */
export function throughBands(gains: readonly number[]): { x: number; db: number }[] {
  const count = gains.length;
  const slopes = gains.slice(1).map((db, index) => db - gains[index]);
  const tangents = gains.map((_, index) => {
    const before = slopes[index - 1];
    const after = slopes[index];
    if (before === undefined || after === undefined || before * after <= 0) return 0;
    return (2 * before * after) / (before + after);
  });
  const points = [{ x: 0, db: gains[0] }];
  for (let index = 0; index < count - 1; index++) {
    for (let step = 0; step < STEPS; step++) {
      const t = step / STEPS;
      const [t2, t3] = [t * t, t * t * t];
      const db =
        (2 * t3 - 3 * t2 + 1) * gains[index] + (t3 - 2 * t2 + t) * tangents[index] + (3 * t2 - 2 * t3) * gains[index + 1] + (t3 - t2) * tangents[index + 1];
      points.push({ x: bandX(index + t, count), db });
    }
  }
  points.push({ x: bandX(count - 1, count), db: gains[count - 1] }, { x: 1, db: gains[count - 1] });
  return points;
}
