import { onWeb } from "@/coreOrigin";
import { useImportsUi } from "../screens/imports/importsUi";

export const IMPORT_SOURCES = ["yandex", "spotify", "apple", "deezer", "youtube", "vk", "soundcloud"] as const;
export type ImportSource = (typeof IMPORT_SOURCES)[number];

export const IMPORT_MODES: Record<ImportSource, "file" | "link" | "account"> = {
  // a browser has no sign-in window, and links to open playlists work everywhere
  yandex: onWeb ? "link" : "account",
  spotify: "link",
  apple: "link",
  deezer: "link",
  youtube: "link",
  vk: "account",
  soundcloud: "account",
};

export function openImportSheet(source: ImportSource): Promise<void> {
  useImportsUi.getState().openImport({ mode: IMPORT_MODES[source] });
  return new Promise((done) => {
    const stop = useImportsUi.subscribe((state) => {
      if (state.sheet !== null) return;
      stop();
      done();
    });
  });
}
