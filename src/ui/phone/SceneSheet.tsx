import { useEffect, useState, type JSX } from "react";
import { createPortal } from "react-dom";
import { pushLayer } from "../components/layers";
import { Icon } from "../icons/Icon";
import type { IconName } from "../icons";
import { useTranslation } from "../ports/i18n";
import { useLyrics } from "../ports/lyrics";
import { usePlayerStore } from "../ports/player";
import { Segmented } from "../screens/settings/controls";
import { setVisualSettings } from "../visual/settings";
import { setStudioOpen } from "../visual/studioOpen";
import { Assets } from "../visual/studio/Assets";
import { ExportClip } from "../visual/studio/ExportClip";
import { Inspector } from "../visual/studio/Inspector";
import theme from "../visual/studio/theme.module.css";
import type { Category } from "../visual/studio/types";
import { MAX_EFFECTS, useSceneEditor } from "../visual/studio/useSceneEditor";
import styles from "./SceneSheet.module.css";

const LEAD_MS = 2_000;
const CLIP_MS = 15_000;

type Tab = Category | "tune";
const TABS: { id: Tab; icon: IconName }[] = [
  { id: "scenes", icon: "studio-scenes" },
  { id: "background", icon: "studio-background" },
  { id: "atmosphere", icon: "studio-effects" },
  { id: "centrepiece", icon: "studio-centre" },
  { id: "lyrics", icon: "studio-text" },
  { id: "media", icon: "studio-media" },
  { id: "tune", icon: "equalizer" },
];

/** The scene studio of a phone: the scene plays above, everything it is made of sits under the thumb. */
export function SceneSheet(): JSX.Element {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>("scenes");
  const { media, selection, mode, scene, notice, save, isChosen, pickPart, importMedia, inspected } = useSceneEditor();
  const track = usePlayerStore((state) => state.currentTrack);
  const durationMs = usePlayerStore((state) => state.durationMs);
  const lines = useLyrics((state) => state.lines);
  const [fromMs] = useState(() => Math.max(0, usePlayerStore.getState().positionMs - LEAD_MS));
  const coverUrl = track?.coverUrl ?? "";

  useEffect(() => {
    const popLayer = pushLayer(() => setStudioOpen(false));
    return () => {
      popLayer();
      setStudioOpen(false);
    };
  }, []);

  // the player dresses every button inside it, so the sheet stands outside
  return createPortal(
    <section className={`${theme.dark} ${styles.sheet}`} role="dialog" aria-label={t("visual.studio.title")}>
      <header className={styles.head}>
        <h2 className={styles.title}>{t("visual.studio.title")}</h2>
        {track ? (
          <ExportClip
            songMs={durationMs}
            artists={track.artists}
            request={{ trackId: track.id, name: track.title, template: scene.template, aspect: "tall", fromMs, lenMs: CLIP_MS, lines, coverUrl, media }}
          />
        ) : null}
        <button type="button" className={theme.primary} onClick={() => setStudioOpen(false)}>
          {t("ui.phone.scene_done")}
        </button>
      </header>
      <nav className={styles.tabs} aria-label={t("visual.studio.title")}>
        {TABS.map(({ id, icon }) => (
          <button key={id} type="button" className={styles.tab} aria-pressed={id === tab} onClick={() => setTab(id)}>
            <Icon name={icon} size={20} />
            <span>{t(id === "tune" ? "ui.phone.scene_tune" : `visual.studio.rail_${id}`)}</span>
          </button>
        ))}
      </nav>
      {tab === "scenes" ? (
        <div className={styles.mode}>
          <Segmented
            label={t("visual.studio.use_options")}
            options={[
              { value: "random", label: t("visual.editor.random") },
              { value: "own", label: t("visual.editor.own") },
            ]}
            value={mode}
            onChange={(next) => setVisualSettings(next === "own" ? { template: next, scene: selection } : { template: next })}
          />
        </div>
      ) : null}
      <div className={styles.body}>
        {tab === "tune" ? (
          <Inspector scene={scene} parts={inspected} coverUrl={coverUrl} media={media} onChange={save} />
        ) : (
          <Assets
            category={tab}
            selection={selection}
            coverUrl={coverUrl}
            media={media}
            isChosen={isChosen}
            onPart={pickPart}
            onScene={save}
            onMedia={importMedia}
            notice={notice}
            full={tab === "atmosphere" && scene.selection.atmosphere.length >= MAX_EFFECTS}
          />
        )}
      </div>
    </section>,
    document.body,
  );
}
