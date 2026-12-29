import { useEffect, useState } from "react";
import { artistGenres, recsChanged, waveTaste, type TasteArtist } from "../../../ports/recs";

const MOST = 8;

export interface WaveStyle {
  name: string;
  artists: string[];
  percent: number;
}

/** What the listener plays most, by artist and by style; asked for once it is `wanted`. */
export function useWaveStyles(wanted = true): { taste: TasteArtist[]; styles: WaveStyle[] } {
  const [taste, setTaste] = useState<TasteArtist[]>([]);
  const [round, setRound] = useState(0);
  useEffect(() => {
    const again = () => setRound((value) => value + 1);
    recsChanged.addEventListener("change", again);
    return () => recsChanged.removeEventListener("change", again);
  }, []);
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    const { signal } = controller;
    void waveTaste().then(
      async (rows) => {
        if (signal.aborted) return;
        setTaste(rows);
        const pending = rows.filter((row) => !row.genres.length).slice();
        const load = async () => {
          while (!signal.aborted && pending.length) {
            const row = pending.shift()!;
            const genres = await artistGenres(row.name, signal).catch(() => []);
            if (!signal.aborted && genres.length) setTaste((current) => current.map((item) => (item.name === row.name ? { ...item, genres } : item)));
          }
        };
        await Promise.all([load(), load()]);
      },
      () => {},
    );
    return () => controller.abort();
  }, [wanted, round]);
  return { taste, styles: stylesOf(taste) };
}

/** An artist of several styles counts for each of them in part, so the shares of the styles shown add up to 100. */
export function stylesOf(taste: readonly TasteArtist[]): WaveStyle[] {
  const styles = new Map<string, { artists: string[]; weight: number }>();
  for (const row of taste) {
    const genres = [...new Set(row.genres)].filter(Boolean);
    for (const name of genres) {
      const style = styles.get(name) ?? { artists: [], weight: 0 };
      style.artists.push(row.name);
      style.weight += row.weight / genres.length;
      styles.set(name, style);
    }
  }
  const top = [...styles].sort(([, a], [, b]) => b.weight - a.weight).slice(0, MOST);
  const total = top.reduce((sum, [, style]) => sum + style.weight, 0);
  if (total <= 0) return [];
  const exact = top.map(([, style]) => (100 * style.weight) / total);
  const percents = exact.map(Math.floor);
  const rest = 100 - percents.reduce((sum, value) => sum + value, 0);
  // what rounding took goes to the shares that lost most
  const lost = exact.map((value, index) => ({ index, by: value - percents[index] })).sort((a, b) => b.by - a.by);
  for (const { index } of lost.slice(0, rest)) percents[index] += 1;
  return top.map(([name, { artists }], index) => ({ name, artists, percent: percents[index] }));
}
