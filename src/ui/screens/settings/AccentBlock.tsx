import { useState, type CSSProperties, type JSX, type PointerEvent } from "react";
import { Popover } from "../../components/Popover";
import { parseColor, toHex } from "../../ports/appearance";
import { useTranslation } from "../../ports/i18n";
import { useCustomizationStore } from "../../ports/settings";
import { ACCENTS } from "../../ports/theme";
import { ColorPicker } from "./ColorPicker";
import styles from "./look.module.css";

const swatch = (colour: string) => ({ "--swatch": colour }) as CSSProperties;

export function AccentSwatches(): JSX.Element {
  const { t } = useTranslation();
  const accent = useCustomizationStore((state) => state.accent);
  const setAccent = useCustomizationStore((state) => state.setAccent);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const own = accent !== null && !ACCENTS.some(({ colour }) => colour === accent) ? accent : null;

  const known = ACCENTS.find(({ colour }) => colour === accent);
  const chosen = accent === null ? t("settings.accent.own") : known ? t(`settings.accent.names.${known.id}`) : t("settings.accent.custom");
  const naming = (name: string) => ({
    "aria-label": name,
    onPointerEnter: (event: PointerEvent) => event.pointerType === "mouse" && setOver(name),
    onPointerLeave: () => setOver(null),
  });

  return (
    <div role="group" aria-label={t("settings.accent.title")} className={styles.accents}>
      <button
        type="button"
        className={styles.accent}
        data-own=""
        aria-pressed={accent === null}
        {...naming(t("settings.accent.own"))}
        onClick={() => setAccent(null)}
      >
        <span className={styles.accentDot} />
      </button>
      {ACCENTS.map(({ id, colour }) => (
        <button
          key={id}
          type="button"
          className={styles.accent}
          data-accent={id}
          aria-pressed={accent === colour}
          {...naming(t(`settings.accent.names.${id}`))}
          onClick={() => setAccent(colour)}
        >
          <span className={styles.accentDot} style={swatch(colour)} />
        </button>
      ))}
      <button
        type="button"
        className={styles.accent}
        data-custom=""
        aria-pressed={own !== null}
        aria-expanded={anchor !== null}
        {...naming(t("settings.accent.custom"))}
        onClick={(event) => setAnchor(event.currentTarget)}
      >
        <span className={styles.accentDot} data-wheel={own ? undefined : ""} style={own ? swatch(own) : undefined} />
      </button>
      <span className={styles.accentName}>{over ?? chosen}</span>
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
