import { useEffect, useState } from "react";
import { artistGenres, waveTaste, type TasteArtist } from "../../../ports/recs";

const MOST = 8;

export interface WaveStyle {
  name: string;
  artists: string[];
  percent: number;
}

/** What the listener plays most, by artist and by style; asked for once it is `wanted`. */
export function useWaveStyles(wanted = true): { taste: TasteArtist[]; styles: WaveStyle[] } {
  const [taste, setTaste] = useState<TasteArtist[]>([]);
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    const { signal } = controller;
    void waveTaste().then(
      async (rows) => {
        if (signal.aborted) return;
        setTaste(rows);
        const pending = rows.filter((row) => !row.genres.length).slice(0, 12);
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
  }, [wanted]);
  const total = taste.reduce((sum, row) => sum + row.weight, 0);
  const styles = [...new Set(taste.flatMap((row) => row.genres))]
    .filter(Boolean)
    .map((name) => {
      const rows = taste.filter((row) => row.genres.includes(name));
      return { name, artists: rows.map((row) => row.name), percent: Math.round((100 * rows.reduce((sum, row) => sum + row.weight, 0)) / total) };
    })
    .sort((a, b) => b.percent - a.percent)
    .slice(0, MOST);
  return { taste, styles };
}
