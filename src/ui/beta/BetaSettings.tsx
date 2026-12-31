import { useId, useState, type CSSProperties, type JSX } from "react";
import { usePlans } from "../plans/plansState";
import { useTranslation } from "../ports/i18n";
import { useCustomizationStore } from "../ports/settings";
import { useLook } from "../ports/theme";
import { Icon } from "../icons/Icon";
import { useEffectsStore } from "../effects";
import panel from "../components/ChoicePanel.module.css";
import { Lens } from "../components/Lens";
import { Segmented, SettingBlock, SettingGroup, SettingRow, Switch } from "../screens/settings/controls";
import { allows, chooseBeta, GLASSES, GLOW_IDS, GLOWS, MOON, PICTURES, SPARKS, tierFor, useBetaShown, useTier, type Picture, type Tier } from "./betaStore";
import { BetaScene } from "./BetaScene";
import styles from "./beta.module.css";

function Lock({ tier }: { tier: Tier }): JSX.Element {
  const { t } = useTranslation();
  return (
    <span className={styles.lock}>
      <Icon name="lock" size={16} />
      {t(`ui.plans.${tier}.name`)}
    </span>
  );
}

function Still({ picture }: { picture: Picture }): JSX.Element {
  // one moving sample at a time: a page of live canvases would run out of contexts
  return picture === "wave" ? (
    <span className={styles.waves} aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
      <i />
      <i />
      <i />
    </span>
  ) : (
    <BetaScene scene={picture} cell={3} sample />
  );
}

export function BetaSettings(): JSX.Element {
  const { t } = useTranslation();
  const { glass, picture, glow, rim, sparks } = useBetaShown();
  const calm = useEffectsStore((state) => state.reduce || state.motion === "none" || state.motion === "little");
  const tier = useTier();
  const wallpaper = useCustomizationStore((state) => state.backgroundImage !== null);
  const black = useLook().black;
  const lens = useId();
  const [seen, setSeen] = useState<Picture>(picture);
  const plans = () => usePlans.setState({ open: true });

  return (
    <SettingGroup>
      <SettingBlock title={t("ui.beta.glass")} description={t("ui.beta.glass_line")} titleKey="ui.beta.glass" descKey="ui.beta.glass_line">
        <div className={styles.glasses} role="group" aria-label={t("ui.beta.glass")}>
          <span className={styles.street} aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          {GLASSES.map((id) => (
            <button
              key={id}
              type="button"
              className={styles.pane}
              data-pane={id}
              data-lens={id === "clear" ? "" : undefined}
              aria-pressed={glass === id}
              onClick={() => chooseBeta({ glass: id })}
            >
              <b>{t(`ui.beta.glass_${id}`)}</b>
              <span>{t(`ui.beta.glass_${id}_line`)}</span>
              {glass === id ? <Icon name="check" size={16} className={styles.paneCheck} /> : null}
            </button>
          ))}
        </div>
      </SettingBlock>
      <SettingRow
        title={t("ui.beta.rim")}
        description={t(glass === "none" ? "ui.beta.rim_solid" : "ui.beta.rim_line")}
        titleKey="ui.beta.rim"
        descKey="ui.beta.rim_line"
        explained
        control={
          <Switch label={t("ui.beta.rim")} checked={rim && glass !== "none"} disabled={glass === "none"} onChange={(next) => chooseBeta({ rim: next })} />
        }
      />
      <SettingRow
        title={t("ui.beta.sparks")}
        description={t(calm ? "ui.beta.sparks_calm" : "ui.beta.sparks_line")}
        titleKey="ui.beta.sparks"
        descKey="ui.beta.sparks_line"
        explained
        control={
          <Segmented
            label={t("ui.beta.sparks")}
            options={SPARKS.map((value) => ({ value, label: t(`ui.beta.sparks_${value}`) }))}
            value={sparks}
            onChange={(value) => chooseBeta({ sparks: value })}
          />
        }
      />
      <SettingBlock title={t("ui.beta.picture")} description={t("ui.beta.picture_line")} titleKey="ui.beta.picture" descKey="ui.beta.picture_line">
        <div className={styles.stage}>
          <Still key={seen} picture={seen} />
        </div>
        <div className={panel.panel} style={{ "--across": 7, "--across-phone": 3 } as CSSProperties} role="group" aria-label={t("ui.beta.picture")}>
          {PICTURES.map((id) => {
            const needs = tierFor(id);
            const open = allows(tier, needs);
            return (
              <button
                key={id}
                type="button"
                className={panel.choice}
                data-double={id === "wave" ? "" : undefined}
                aria-pressed={picture === id}
                aria-label={needs && !open ? `${t(`ui.beta.picture_${id}`)}, ${t(`ui.plans.${needs}.name`)}` : undefined}
                title={needs && !open ? t(`ui.plans.${needs}.name`) : undefined}
                data-seen={seen === id ? "" : undefined}
                onPointerEnter={(event) => event.pointerType === "mouse" && setSeen(id)}
                onFocus={() => setSeen(id)}
                onClick={() => {
                  setSeen(id);
                  if (open) chooseBeta({ picture: id });
                  else plans();
                }}
              >
                {picture === id ? <Lens group={lens} value={picture} radius={18} /> : null}
                {t(`ui.beta.picture_${id}`)}
                {needs && !open ? <Icon name="lock" size={16} /> : null}
              </button>
            );
          })}
        </div>
      </SettingBlock>
      <SettingBlock
        title={t("ui.beta.glow")}
        description={t(wallpaper ? "ui.beta.glow_hidden" : black ? "ui.beta.glow_black" : "ui.beta.glow_line")}
        titleKey="ui.beta.glow"
        descKey="ui.beta.glow_line"
      >
        <div className={styles.glows} role="group" aria-label={t("ui.beta.glow")}>
          {GLOW_IDS.map((id) => {
            const needs = tierFor(id);
            const open = allows(tier, needs);
            return (
              <button
                key={id}
                type="button"
                aria-pressed={glow === id}
                style={{ "--drop": GLOWS[id] ?? MOON } as CSSProperties}
                onClick={() => (open ? chooseBeta({ glow: id }) : plans())}
              >
                <span className={styles.night} aria-hidden="true">
                  <i />
                  <i />
                  {glow === id ? <Icon name="check" size={16} /> : null}
                  {needs && !open ? <Lock tier={needs} /> : null}
                </span>
                {t(`ui.beta.glow_${id}`)}
              </button>
            );
          })}
        </div>
      </SettingBlock>
    </SettingGroup>
  );
}
