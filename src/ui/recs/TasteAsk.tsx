import { useState, type JSX } from "react";
import { useFavorites } from "../ports/favorites";
import { useTranslation } from "../ports/i18n";
import { useSync } from "../ports/sync";
import { useTour } from "../tour/tourStore";
import { FavoritesSheet } from "./FavoritesSheet";
import { markTasteLater, tasteWanted } from "./tasteAsked";

/** Home closes and opens again as the listener moves about; "Later" holds until the next launch. */
let putOff = false;

/** Asks for favourite artists when the app opens, so My Wave has something to start from. */
export function TasteAsk({ ready }: { ready: boolean }): JSX.Element {
  const { t } = useTranslation();
  const touring = useTour((state) => state.phase !== "off");
  const [wanted, setWanted] = useState(() => !putOff && tasteWanted());
  const artists = useFavorites();
  const sync = useSync();
  // a device just signed in gets the account's choice in a moment
  const settled = sync !== null && (sync.account === null || sync.lastSyncAt !== null || sync.lastError !== null);

  const later = () => {
    putOff = true;
    markTasteLater();
    setWanted(false);
  };
  return (
    <FavoritesSheet
      open={wanted && ready && !touring && settled && artists?.length === 0 && tasteWanted()}
      text={t("ui.taste_ask.text")}
      leave={t("ui.taste_ask.later")}
      onLeave={later}
      onSaved={() => setWanted(false)}
    />
  );
}
