import { useState, type CSSProperties, type JSX } from "react";
import { Popover } from "../../components/Popover";
import { Icon } from "../../icons/Icon";
import { parseColor, toHex } from "../../ports/appearance";
import { useTranslation } from "../../ports/i18n";
import { useCustomizationStore } from "../../ports/settings";
import { ACCENTS, onAccent } from "../../ports/theme";
import { ColorPicker } from "./ColorPicker";
import styles from "./look.module.css";

const swatch = (colour: string) => ({ "--swatch": colour, "--on-swatch": onAccent(colour) }) as CSSProperties;

export function AccentSwatches(): JSX.Element {
  const { t } = useTranslation();
  const accent = useCustomizationStore((state) => state.accent);
  const setAccent = useCustomizationStore((state) => state.setAccent);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const own = accent !== null && !ACCENTS.some(({ colour }) => colour === accent) ? accent : null;

  return (
    <div role="group" aria-label={t("settings.accent.title")} className={styles.accents}>
      <button type="button" className={styles.accent} data-own="" aria-pressed={accent === null} onClick={() => setAccent(null)}>
        <span className={styles.accentDot}>{accent === null ? <Icon name="check" size={16} /> : null}</span>
        <span className={styles.accentName}>{t("settings.accent.own")}</span>
      </button>
      {ACCENTS.map(({ id, colour }) => (
        <button key={id} type="button" className={styles.accent} data-accent={id} aria-pressed={accent === colour} onClick={() => setAccent(colour)}>
          <span className={styles.accentDot} style={swatch(colour)}>
            {accent === colour ? <Icon name="check" size={16} /> : null}
          </span>
          <span className={styles.accentName}>{t(`settings.accent.names.${id}`)}</span>
        </button>
      ))}
      <button
        type="button"
        className={styles.accent}
        data-custom=""
        aria-pressed={own !== null}
        aria-expanded={anchor !== null}
        onClick={(event) => setAnchor(event.currentTarget)}
      >
        <span className={styles.accentDot} data-wheel={own ? undefined : ""} style={own ? swatch(own) : undefined}>
          <Icon name={own ? "check" : "add"} size={16} />
        </span>
        <span className={styles.accentName}>{t("settings.accent.custom")}</span>
      </button>
      {anchor ? (
        <Popover open solid anchor={anchor} onClose={() => setAnchor(null)} title={t("settings.accent.custom")} width={300}>
          <ColorPicker
            value={accent ?? ACCENTS[2].colour}
            translucent={false}
            label={t("settings.accent.title")}
            onInput={(value) => setAccent(toHex(parseColor(value)))}
            onCommit={(value) => setAccent(toHex(parseColor(value)))}
          />
        </Popover>
      ) : null}
    </div>
  );
}
