import { useState, type JSX } from "react";
import { Popover } from "../components/Popover";
import { Icon } from "../icons/Icon";
import type { IconName } from "../icons";
import { useTranslation } from "../ports/i18n";
import type { Track } from "../ports/player";
import { AddToPlaylistPopover } from "../shell/popovers/AddToPlaylistPopover";
import { SoundPopover, soundTitle, SoundTrailing, type SoundTab } from "../shell/popovers/SoundPopover";
import { useShellStore } from "../shell/shellStore";
import { PlayerMore } from "../shell/popovers/PlayerMore";
import styles from "./phone.module.css";

/** The bottom row of the full player: what the desktop keeps in its player bar. */
export function PlayerTools({ track, lyrics, tiles, onLyrics }: { /** Tiles side by side, without words. */ tiles?: boolean; track: Track; lyrics: boolean; onLyrics(): void }): JSX.Element {
  const { t, locale } = useTranslation();
  const [panel, setPanel] = useState<"sound" | "add">("sound");
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<SoundTab>("eq");
  const setQueueOpen = useShellStore((state) => state.setQueueOpen);
  const show = (next: typeof panel) => () => {
    setPanel(next);
    setOpen(true);
  };
  const tools: { icon: IconName; label: string; run(): void; on?: boolean }[] = [
    { icon: "lyrics", label: t("ui.phone.lyrics"), run: onLyrics, on: lyrics },
    { icon: "queue", label: t("ui.phone.queue"), run: () => setQueueOpen(true) },
  ];
  return (
    <>
      <button className={tiles ? styles.tileAdd : styles.addTrack} type="button" aria-label={t("ui.phone.add")} onClick={show("add")} data-hold="">
        <Icon name="playlist-add" size={24} />
      </button>
      <div className={tiles ? styles.tiles : styles.tools} data-hold="">
        {tools.map(({ icon, label, run, on }) => (
          <button key={icon} type="button" className={tiles ? undefined : styles.toolButton} aria-label={label} aria-pressed={on} onClick={run}>
            {icon === "lyrics" && !tiles ? <span className={styles.cc} aria-hidden="true">CC</span> :
              <Icon name={icon} size={24} />}
          </button>
        ))}
        <PlayerMore track={track} className={tiles ? undefined : styles.toolButton} show={next => { setTab(next); show("sound")(); }} />
        <Popover
          open={open}
          anchor={null}
          onClose={() => setOpen(false)}
          title={panel === "sound" ? soundTitle(tab, t, locale === "ru") : t("ui.add.title")}
          width={440}
          trailing={panel === "sound" ? <SoundTrailing tab={tab} /> : undefined}
        >
          {panel === "sound" ? <SoundPopover tab={tab} /> : <AddToPlaylistPopover track={track} onDone={() => setOpen(false)} />}
        </Popover>
      </div>
    </>
  );
}
