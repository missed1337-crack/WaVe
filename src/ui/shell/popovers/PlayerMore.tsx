import { useState, useSyncExternalStore } from "react";
import { Menu, type MenuItem } from "../../components/Menu";
import { IconButton } from "../../components/IconButton";
import type { IconName } from "../../icons";
import { useTranslation } from "../../ports/i18n";
import { saveSong } from "../../ports/exports";
import { useSavedSongsWatch, useSongSave } from "../../ports/savedSongs";
import type { Track } from "../../ports/player";
import { textures, observeTextures } from "../../ports/sound";
import { usePlayerStore } from "../../ports/player";
import { trackMenuHead } from "../../screens/entity/trackMenu";
import { useTrackWave } from "../trackWave";
import { soundTitle, type SoundTab } from "./SoundPopover";

export function PlayerMore({ track, show, className }: {
  track: Track;
  show(tab: SoundTab, anchor: HTMLElement): void;
  className?: string;
}) {
  const { t, locale } = useTranslation();
  const ru = locale === "ru";
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const effects = useSyncExternalStore(observeTextures, textures);
  const sound = (tab: SoundTab, icon: IconName): MenuItem =>
    ({ icon, label: soundTitle(tab, t, ru), tour: `sound-${tab}`, onSelect: () => { if (anchor) show(tab, anchor); } });
  const wave = useTrackWave(ru);
  const radio = usePlayerStore((state) => Boolean(state.playbackContext?.startsWith("radio:")));
  useSavedSongsWatch();
  const save = useSongSave(track.id);
  const items: MenuItem[] = [
    { icon:radio ? "check" : "radio", label:ru ? "Моя волна по треку" : "Track radio", disabled:wave.busy, onSelect:() => void wave.start(track) },
    "separator",
    sound("eq", "equalizer"),
    sound("space", "reverb"),
    sound("crusher", effects.crusher ? "check" : "recognize"),
    sound("vinyl", effects.vinyl ? "check" : "album"),
    sound("speed", "speed"),
    sound("sleep", "sleep"),
    sound("moments", "moment"),
    "separator",
    { icon:save === "saved" ? "downloaded" : "download", label:save === "saved" ? t("ui.export.mark_saved") : save === "waiting" ? t("ui.export.mark_waiting") : ru ? "Скачать" : "Download", disabled:save === "waiting", onSelect:() => void saveSong(track) },
  ];
  return <>
    <IconButton icon="more" label={ru ? "Ещё" : "More"} aria-haspopup="menu" aria-expanded={!!anchor}
      data-tour="sound" className={className} onClick={event => setAnchor(event.currentTarget)} />
    <Menu open={!!anchor} anchor={anchor} items={items} head={trackMenuHead(track)} onClose={() => setAnchor(null)} />
  </>;
}
