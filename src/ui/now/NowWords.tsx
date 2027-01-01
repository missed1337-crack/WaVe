import { useState, type JSX } from "react";
import { Popover } from "../components/Popover";
import { Icon } from "../icons/Icon";
import type { IconName } from "../icons";
import { HIGHLIGHT_MODES, MODE_TEXT, setHighlightMode, useHighlightMode, type HighlightMode } from "../karaoke/highlightMode";
import { layoutFor } from "../karaoke/layout";
import { LyricsPane } from "../karaoke/LyricsPane";
import { AddLyrics, MadeMark, TimeWords } from "../karaoke/MadeLyrics";
import { useRomanization } from "../karaoke/romanization";
import { useLyricsVersions } from "../karaoke/versions";
import { useTranslation } from "../ports/i18n";
import { lyricsCommands, lyricsErrorText, useLyrics, versionLabel } from "../ports/lyrics";
import { phone } from "../ports/platform";
import { playerEngine, type Track } from "../ports/player";
import { openLyricsTool } from "../screens/lyrics/lyricsTools";
import styles from "./Words.module.css";

const SHIFT_MS = 100;

/** Large and heavy, in the ink of the page: the same letters as the name of the song under them. */
const LOOK = {
  ...layoutFor(1200).lyrics,
  fontSize: phone ? 29 : 36,
  fontWeight: phone ? 760 : 700,
  ...(phone ? {} : { font: "var(--n-font)" }),
  activeColor: "var(--n-ink)",
  inactiveColor: "color-mix(in srgb, var(--n-ink) 28%, transparent)",
};

/** The words of the song in the place of its cover. A press on a line goes there. */
export function NowWords({ track }: { track: Track }): JSX.Element | null {
  const { t } = useTranslation();
  const chosen = useHighlightMode();
  const mode: HighlightMode = useLyrics((state) => state.wordTimed) ? chosen : "line";
  const status = useLyrics((state) => (state.trackId === track.id ? state.status : "loading"));
  if (status === "ready") return <LyricsPane onSeek={(ms) => void playerEngine.seek(ms)} layout={LOOK} mode={mode} />;
  if (status === "none") return <AddLyrics track={track} />;
  const text = status === "instrumental" ? t("ui.karaoke.instrumental") : lyricsErrorText({ status }, t);
  return text ? (
    <div className={styles.quiet}>
      <h2 className={styles.emptyTitle}>{text}</h2>
    </div>
  ) : null;
}

/** When the words come, how they are lit, which version of them it is. */
export function WordsButton({ track, scene, className }: { track: Track; /** The scene lights its words itself. */ scene: boolean; className?: string }): JSX.Element {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} aria-label={t("ui.karaoke.lyrics_tools")} aria-expanded={open} onClick={() => setOpen(true)}>
        <Icon name="equalizer" size={20} />
      </button>
      <Popover open={open} anchor={null} onClose={() => setOpen(false)} title={t("ui.now.words")} width={440}>
        <WordsSheet track={track} scene={scene} onClose={() => setOpen(false)} />
      </Popover>
    </>
  );
}

function WordsSheet({ track, scene, onClose }: { track: Track; scene: boolean; onClose(): void }): JSX.Element {
  const { t } = useTranslation();
  const offsetMs = useLyrics((state) => state.offsetMs);
  const synced = useLyrics((state) => state.synced);
  const wordTimed = useLyrics((state) => state.wordTimed);
  const trackId = useLyrics((state) => state.trackId);
  const chosen = useHighlightMode();
  const latin = useRomanization();
  const { all, active, improve } = useLyricsVersions();
  const go = (run: () => void) => () => {
    onClose();
    run();
  };
  const ways: { icon: IconName; label: string; run(): void }[] = [
    { icon: "search", label: t("ui.lyrics.find"), run: () => openLyricsTool(track, "find") },
    { icon: "clock", label: t("ui.lyrics.time_words"), run: () => openLyricsTool(track, "time") },
    { icon: "edit", label: t("ui.lyrics.edit"), run: () => openLyricsTool(track, "edit") },
  ];
  return (
    <div className={styles.sheet}>
      {synced ? (
        <div className={styles.shift}>
          <button type="button" aria-label={t("ui.karaoke.earlier")} onClick={() => lyricsCommands.nudgeOffset(-SHIFT_MS)}>
            <Icon name="remove" size={24} />
          </button>
          <button type="button" aria-label={t("ui.karaoke.offset")} disabled={offsetMs === 0} onClick={() => lyricsCommands.clearOffset()}>
            <b>{t("ui.now.shift_by", { seconds: (offsetMs / 1000).toFixed(1) })}</b>
            <small>{t("ui.now.shift")}</small>
          </button>
          <button type="button" aria-label={t("ui.karaoke.later")} onClick={() => lyricsCommands.nudgeOffset(SHIFT_MS)}>
            <Icon name="add" size={24} />
          </button>
        </div>
      ) : null}
      {wordTimed && !scene ? (
        <div role="group" aria-label={t("ui.karaoke.highlight")} className={styles.modes}>
          {HIGHLIGHT_MODES.map((option) => (
            <button key={option} type="button" aria-pressed={option === chosen} title={t(MODE_TEXT[option].hint)} onClick={() => setHighlightMode(option)}>
              {t(MODE_TEXT[option].label)}
            </button>
          ))}
        </div>
      ) : null}
      {all.length > 1 ? (
        <div role="group" aria-label={t("ui.karaoke.version")} className={styles.versions}>
          {all.map((version) => (
            <button key={version.provider} type="button" aria-pressed={version.provider === active} onClick={() => lyricsCommands.chooseVersion(version.provider)}>
              {versionLabel(version, t)}
            </button>
          ))}
        </div>
      ) : null}
      <div className={styles.ways}>
        {latin.available ? (
          <button type="button" aria-pressed={latin.on} title={t(latin.kanaOnly ? "ui.karaoke.romanize_kana" : "ui.karaoke.romanize")} onClick={latin.toggle}>
            <b aria-hidden="true">Aa</b>
            {t("ui.now.latin")}
          </button>
        ) : null}
        {improve ? (
          <button type="button" onClick={go(improve)}>
            <Icon name="recognize" size={24} />
            {t("ui.karaoke.word_timing.improve")}
          </button>
        ) : null}
        {ways.map(({ icon, label, run }) => (
          <button key={icon} type="button" onClick={go(run)}>
            <Icon name={icon} size={24} />
            {label}
          </button>
        ))}
      </div>
      <div className={styles.timing}>
        <TimeWords trackId={trackId} have={wordTimed ? "words" : synced ? "lines" : "plain"} />
      </div>
      <MadeMark track={track} />
    </div>
  );
}
