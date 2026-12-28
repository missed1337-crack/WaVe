import type { JSX } from "react";
import { Slider } from "../components/Slider";
import { coverSrc } from "../ports/covers";
import { useTranslation } from "../ports/i18n";
import { usePlayerStore } from "../ports/player";
import { Segmented, SettingBlock, SettingRow, Switch } from "../screens/settings/controls";
import { MAX_COVER_BLUR, MAX_COVER_CORNER, MAX_COVER_DIM, PLAY_COLOURS, PLAYER_LAYOUTS, usePlayerLook } from "./playerLook";
import styles from "./LookRows.module.css";

const THUMB_PX = 96;

/** How the full player looks. The same rows stand in the settings and in the player itself. */
export function PlayerLookRows(): JSX.Element {
  const { t } = useTranslation();
  const look = usePlayerLook();
  const cover = usePlayerStore((state) => state.currentTrack?.coverUrl ?? "");
  const thumb = coverSrc(cover, THUMB_PX, window.devicePixelRatio);
  const slider = (key: "blur" | "dim" | "corner", max: number, unit: string) => (
    <SettingRow
      title={t(`ui.phone.look.${key}`)}
      titleKey={`ui.phone.look.${key}`}
      control={
        <span className={styles.slider} data-wide="">
          <Slider
            label={t(`ui.phone.look.${key}`)}
            value={look[key]}
            min={0}
            max={max}
            step={1}
            format={(value) => `${value}${unit}`}
            onChange={(value) => look.change({ [key]: value })}
          />
        </span>
      }
    />
  );
  return (
    <>
      <SettingBlock title={t("ui.phone.look.cover")} titleKey="ui.phone.look.cover">
        <div className={styles.layouts} role="group" aria-label={t("ui.phone.look.title")}>
          {PLAYER_LAYOUTS.map((layout) => (
            <button key={layout} type="button" className={styles.layout} aria-pressed={layout === look.layout} onClick={() => look.change({ layout })}>
              <span className={styles.mini} data-layout={layout} aria-hidden="true">
                <span className={styles.miniCover} style={thumb ? { backgroundImage: `url("${thumb}")` } : undefined} />
                <span className={styles.miniLines} />
                <span className={styles.miniPlay} />
              </span>
              {t(`ui.phone.look.layout_${layout}`)}
            </button>
          ))}
        </div>
      </SettingBlock>
      {look.layout === "backdrop" ? slider("blur", MAX_COVER_BLUR, " px") : null}
      {look.layout === "backdrop" ? slider("dim", MAX_COVER_DIM, "%") : null}
      {look.layout === "card" ? slider("corner", MAX_COVER_CORNER, " px") : null}
      <SettingRow
        title={t("ui.phone.look.play")}
        titleKey="ui.phone.look.play"
        control={
          <Segmented
            label={t("ui.phone.look.play")}
            options={PLAY_COLOURS.map((value) => ({ value, label: t(`ui.phone.look.play_${value}`) }))}
            value={look.play}
            onChange={(play) => look.change({ play })}
          />
        }
      />
      <SettingRow
        title={t("ui.phone.look.centred")}
        titleKey="ui.phone.look.centred"
        control={<Switch label={t("ui.phone.look.centred")} checked={look.centred} onChange={(centred) => look.change({ centred })} />}
      />
    </>
  );
}
