import { useEffect, useMemo, useRef, useState, type CSSProperties, type JSX } from "react";
import { IconButton } from "../components/IconButton";
import { Tabs } from "../components/Tabs";
import { aboveName } from "../phone/sceneFrame";
import { OnSongPage } from "../karaoke/songPage";
import { useCoverSrc } from "../ports/covers";
import { useTranslation } from "../ports/i18n";
import { lyricsCommands, useLyrics } from "../ports/lyrics";
import { phone } from "../ports/platform";
import { usePlayerStore, type Track } from "../ports/player";
import { useLook } from "../ports/theme";
import { templateFor } from "../ports/visual";
import { useAutoWordTiming } from "../ports/wordTiming";
import { ArtistLinks } from "../shell/ArtistLinks";
import { useShellStore } from "../shell/shellStore";
import { SwarmAnchor } from "../swarm/SwarmAnchor";
import { useSwarm } from "../swarm/swarmStore";
import { Stage } from "../visual/Stage";
import { setVisualSettings, useVisualSettings } from "../visual/settings";
import { setStudioOpen, useStudioOpen } from "../visual/studioOpen";
import { useBreath } from "./breath";
import { LONGEST, shortTitle, useFittedTitle } from "./fitTitle";
import { NowLines } from "./NowLines";
import { NowPhone } from "./NowPhone";
import { NowWords, WordsButton } from "./NowWords";
import { UpNext } from "./UpNext";
import { widestWord } from "./wordWidth";
import styles from "./Now.module.css";

function NowCover({ track }: { track: Track }): JSX.Element {
  const alive = useSwarm((state) => state.alive);
  const settled = useSwarm((state) => state.settled);
  const [held, setHeld] = useState(false);
  const picture = useRef<HTMLImageElement>(null);
  const src = useCoverSrc(track.coverUrl, 560);
  useBreath(picture);
  return (
    <div
      className={styles.cover}
      onPointerDown={() => setHeld(true)}
      onPointerUp={() => setHeld(false)}
      onPointerCancel={() => setHeld(false)}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
    >
      {track.coverUrl ? <SwarmAnchor rank={2} shape={{ kind: "cover", src: track.coverUrl, round: 0.07, relief: 110 }} className={styles.place} /> : null}
      <img ref={picture} src={src} alt="" draggable={false} data-shown={!alive || (settled === track.coverUrl && !held) ? "" : undefined} />
    </div>
  );
}

/** What plays now, as a page of its own: the swarm under the app lies down into the cover of the song. */
export function Now({ onClose }: { onClose(): void }): JSX.Element | null {
  const track = usePlayerStore((state) => state.currentTrack);
  useEffect(() => {
    if (track) lyricsCommands.follow(track);
  }, [track]);
  if (!track) return null;
  return <OnSongPage value={true}>{phone ? <NowPhone track={track} onClose={onClose} /> : <NowDesk track={track} onClose={onClose} />}</OnSongPage>;
}

type View = "cover" | "words" | "scene";

/** What stands in the large place of the page. The scene is remembered, the words only until the app is closed. */
function useView(): [View, (view: View) => void] {
  const words = useShellStore((state) => state.nowWords);
  const { enabled, stage } = useVisualSettings();
  const show = (view: View) => {
    useShellStore.setState({ nowWords: view === "words" });
    setVisualSettings(view === "scene" ? { enabled: true, chosen: true, stage: true } : { stage: false });
  };
  return [enabled && stage ? "scene" : words ? "words" : "cover", show];
}

function NowScene({ track }: { track: Track }): JSX.Element {
  const visual = useVisualSettings();
  const light = useLook().mode === "light";
  const lines = useLyrics((state) => state.lines);
  const timedWords = lines.some((line) => line.words?.length);
  const scene = useMemo(
    () => aboveName(templateFor(visual.template, track.id, timedWords, visual.scene, light)),
    [visual.template, track.id, timedWords, visual.scene, light],
  );
  // the studio shows the scene itself
  const editing = useStudioOpen();
  return (
    <div className={styles.screen}>
      {editing ? null : <Stage className={styles.canvas} template={scene} aspect="wide" coverUrl={track.coverUrl ?? ""} lines={lines} media={visual.media} />}
      <span className={styles.screenDim} />
    </div>
  );
}

function NowDesk({ track, onClose }: { track: Track; onClose(): void }): JSX.Element {
  const { t } = useTranslation();
  const [view, show] = useView();
  const title = useRef<HTMLHeadingElement>(null);
  useFittedTitle(title, `${track.id}|${view}`);
  const ready = useLyrics((state) => state.status === "ready" && state.trackId === track.id);
  const lineOnly = useLyrics((state) => state.synced && !state.wordTimed);
  useAutoWordTiming(ready ? track.id : null, lineOnly);
  return (
    <section className={styles.now} aria-label={t("ui.now.title")} data-now-page="" data-view={view}>
      <header className={styles.head}>
        {ready && view !== "cover" ? <WordsButton track={track} scene={view === "scene"} className={styles.round} /> : null}
        {view === "scene" ? <IconButton icon="edit" label={t("visual.editor.edit")} className={styles.round} onClick={() => setStudioOpen(true)} /> : null}
        <IconButton icon="chevron-down" label={t("ui.now.close")} className={styles.round} onClick={onClose} />
        <Tabs<View>
          label={t("ui.now.view")}
          items={[
            { id: "cover", label: t("ui.now.cover") },
            { id: "words", label: t("ui.now.lyrics") },
            { id: "scene", label: t("ui.now.scene") },
          ]}
          value={view}
          onChange={show}
        />
      </header>
      {view === "cover" ? <NowCover track={track} /> : <SwarmAnchor rank={3} shape={{ kind: "scene", scene: "dust" }} className={styles.air} />}
      {view === "scene" ? <NowScene track={track} /> : null}
      {view === "words" ? (
        <div className={styles.words} key={track.id}>
          <NowWords track={track} />
        </div>
      ) : null}
      <div className={styles.about} key={`${track.id}|${view}`}>
        <div className={styles.names}>
          <h1
            ref={title}
            className={styles.title}
            title={track.title.length > LONGEST ? track.title : undefined}
            style={{ "--long": Math.min(1, track.title.length / 34), "--word": widestWord(track.title) } as CSSProperties}
          >
            {shortTitle(track.title)}
          </h1>
          <p className={styles.artist}>
            <ArtistLinks track={track} />
          </p>
        </div>
        {view === "cover" ? <NowLines trackId={track.id} otherwise={<UpNext />} /> : view === "words" ? <UpNext /> : null}
      </div>
    </section>
  );
}
