import { useEffect, useMemo, useRef, useState } from "react";
import { MEDIA_REFUSALS } from "../../mediaFiles";
import { useTranslation } from "../../ports/i18n";
import { importSceneMedia, partsFor, sceneOf, SCENES, type Part, type Selection } from "../../ports/visual";
import { chooseScene, setVisualSettings, useVisualSettings, visualSettings } from "../settings";
import { applyPick } from "./pick";
import { useHistory } from "./useHistory";

export const MAX_EFFECTS = 3;
const START: Selection = SCENES[0].selection;
const NOTICE_MS = 3_200;
const ALL_PARTS = [...partsFor("background"), ...partsFor("atmosphere"), ...partsFor("centrepiece"), ...partsFor("lyrics")];

/** The scene being put together: what is picked, what can be tuned, why a pick was refused. */
export function useSceneEditor() {
  const { t } = useTranslation();
  const visual = useVisualSettings();
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<number | undefined>(undefined);
  const showNotice = (text: string) => {
    window.clearTimeout(noticeTimer.current);
    setNotice(text);
    noticeTimer.current = window.setTimeout(() => setNotice(null), NOTICE_MS);
  };
  useEffect(() => () => window.clearTimeout(noticeTimer.current), []);
  const selection = visual.scene ?? START;
  const mode: "own" | "random" = visual.template === "random" ? "random" : "own";
  const scene = useMemo(() => sceneOf(selection), [selection]);
  const history = useHistory(selection, chooseScene);

  const save = (next: Selection) => {
    if (JSON.stringify(next) !== JSON.stringify(selection)) history.commit(next);
  };
  const isChosen = (part: Part) => (part.slot === "atmosphere" ? scene.selection.atmosphere.includes(part.id) : scene.selection[part.slot] === part.id);
  const pickPart = (part: Part) => {
    const result = applyPick(scene.selection, part, MAX_EFFECTS);
    if (result.selection) save(result.selection);
    if (result.notice) {
      const values = Object.fromEntries(
        Object.entries(result.notice.values ?? {}).map(([name, id]) => [name, name === "max" ? id : t(`visual.part.${id}.title`)]),
      );
      showNotice(t(result.notice.key, values));
    }
  };
  const importMedia = (file: File) => {
    void importSceneMedia(file).then((result) => {
      if ("error" in result) return showNotice(t(MEDIA_REFUSALS[result.error]));
      setVisualSettings({ media: result.media });
      const chosen = visualSettings().scene ?? START;
      if (!["ascii", "media"].includes(sceneOf(chosen).selection.background)) history.commit({ ...chosen, background: "media" });
    });
  };
  const inspected = [scene.selection.background, ...scene.selection.atmosphere, scene.selection.centrepiece, scene.selection.lyrics]
    .map((id) => ALL_PARTS.find((part) => part.id === id))
    .filter((part): part is Part => Boolean(part));

  return { media: visual.media, selection, mode, scene, history, notice, save, isChosen, pickPart, importMedia, inspected };
}
