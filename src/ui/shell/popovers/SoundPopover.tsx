import type { JSX } from "react";
import { POPOVER } from "../../geometry";
import type { TFunction } from "../../ports/i18n";
import { TexturePanel } from "./TexturePanel";
import { EqHeader, EqPanel } from "./EqPanel";
import { SleepPanel, SleepStatus } from "./SleepPanel";
import { SpaceHeader, SpacePanel } from "./SpacePanel";
import { MomentsPanel } from "./MomentsPanel";
import { SpeedPanel } from "./SpeedPanel";
import styles from "./popovers.module.css";

type MainTab = "eq" | "speed" | "space" | "sleep" | "moments";

export type SoundTab = MainTab | "crusher" | "vinyl";
export const SOUND_TABS: { id: MainTab; width: 380 | 440 }[] = [
  { id: "eq", width: POPOVER.sound },
  { id: "speed", width: POPOVER.soundNarrow },
  { id: "space", width: POPOVER.soundNarrow },
  { id: "sleep", width: POPOVER.soundNarrow },
  { id: "moments", width: POPOVER.soundNarrow },
];

/** One name for the row in the three-dot menu and for the window it opens. */
export function soundTitle(tab: SoundTab, t: TFunction, ru: boolean): string {
  if (tab === "space") return ru ? "Пространство" : "Space";
  if (tab === "sleep") return ru ? "Таймер сна" : "Sleep timer";
  if (tab === "crusher") return ru ? "Биткрашер" : "Bitcrusher";
  if (tab === "vinyl") return ru ? "Винил" : "Vinyl";
  if (tab === "speed") return t("ui.sound.tab_speed");
  return t(tab === "moments" ? "ui.sound.tab_moments" : "ui.sound.tab_eq");
}

function panelOf(tab: SoundTab): JSX.Element {
  if (tab === "crusher" || tab === "vinyl") return <TexturePanel effect={tab} />;
  if (tab === "eq") return <EqPanel />;
  if (tab === "speed") return <SpeedPanel />;
  if (tab === "space") return <SpacePanel />;
  if (tab === "sleep") return <SleepPanel />;
  return <MomentsPanel />;
}

export function SoundPopover({ tab }: { tab: SoundTab }): JSX.Element {
  return (
    <div className={styles.body} data-sound-panel={tab}>
      {panelOf(tab)}
    </div>
  );
}

export function SoundTrailing({ tab }: { tab: SoundTab }): JSX.Element | null {
  if (tab === "eq") return <EqHeader />;
  if (tab === "space") return <SpaceHeader />;
  if (tab === "sleep") return <SleepStatus />;
  return null;
}
