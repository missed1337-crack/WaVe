import { useEffect } from "react";
import { create } from "zustand";
import { css, dyeOf, sourceOf, type Dye, type Lch } from "../dye";
import { coverSrc } from "../ports/covers";
import { usePlayingCover } from "../ports/player";
import { useCustomizationStore } from "../ports/settings";
import { useLook } from "../ports/theme";

const SAMPLE_PX = 64;

/** The colours of the song that plays; null while nothing does. */
export const useSongColour = create<{ source: Lch | null; dye: Dye | null }>(() => ({ source: null, dye: null }));

async function sourceOfCover(url: string): Promise<Lch | null> {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = coverSrc(url, SAMPLE_PX, 1);
  try {
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = SAMPLE_PX;
    canvas.height = SAMPLE_PX;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(image, 0, 0, SAMPLE_PX, SAMPLE_PX);
    return sourceOf(context.getImageData(0, 0, SAMPLE_PX, SAMPLE_PX).data);
  } catch {
    return null;
  }
}

/** Reads the cover of every song that starts and hands its colours to the styles as --song-… */
export function useSongColours(): void {
  const wanted = useCustomizationStore((state) => state.coverGlow);
  const playing = usePlayingCover();
  const cover = wanted ? playing : undefined;
  const { mode, black } = useLook();
  const source = useSongColour((state) => state.source);
  useEffect(() => {
    if (!cover) return useSongColour.setState({ source: null });
    let live = true;
    void sourceOfCover(cover).then((found) => {
      if (live && found) useSongColour.setState({ source: found });
    });
    return () => {
      live = false;
    };
  }, [cover]);
  useEffect(() => {
    const dye = source ? dyeOf(source, mode === "light" ? "light" : black ? "black" : "cover") : null;
    useSongColour.setState({ dye });
    const root = document.documentElement.style;
    const names = { "--song": dye?.thread, "--song-deep": dye?.panel, "--song-raise": dye?.raise, "--song-cloth": dye?.cloth } as const;
    for (const [name, colour] of Object.entries(names)) {
      if (colour) root.setProperty(name, css(colour));
      else root.removeProperty(name);
    }
  }, [source, mode, black]);
}
