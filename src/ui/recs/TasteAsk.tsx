import { useState, type JSX } from "react";
import { Sheet } from "../components/Sheet";
import { useTranslation } from "../ports/i18n";
import { seedFavorites, type FavoritePick } from "../ports/recs";
import { useTour } from "../tour/tourStore";
import { TastePicker } from "./TastePicker";
import { markTasteAsked, markTasteLater, tasteWanted } from "./tasteAsked";
import styles from "./TasteAsk.module.css";

const ROWS = 5;
/** Fewer would leave the wave with too few songs to go round. */
const LEAST = 3;

/** Home closes and opens again as the listener moves about; "Later" holds until the next launch. */
let putOff = false;

/** Asks for favourite artists when the app opens, so My Wave has something to start from. */
export function TasteAsk({ ready }: { ready: boolean }): JSX.Element {
  const { t } = useTranslation();
  const touring = useTour((state) => state.phase !== "off");
  const [wanted, setWanted] = useState(() => !putOff && tasteWanted());

  const start = async (picks: FavoritePick[]) => {
    try {
      await seedFavorites(picks);
    } catch {
      return false;
    }
    markTasteAsked();
    setWanted(false);
    return true;
  };
  const later = () => {
    putOff = true;
    markTasteLater();
    setWanted(false);
  };

  return (
    <Sheet
      glass
      open={wanted && ready && !touring && tasteWanted()}
      onClose={later}
      title={t("ui.taste_ask.title")}
      actions={[{ label: t("ui.taste_ask.later"), onClick: later }]}
    >
      <p className={styles.text}>{t("ui.taste_ask.text")}</p>
      <TastePicker artists least={LEAST} rows={ROWS} action={t("ui.taste_ask.use")} start={start} className={styles.picker} />
    </Sheet>
  );
}
