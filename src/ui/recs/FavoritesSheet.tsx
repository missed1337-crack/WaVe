import type { JSX } from "react";
import { Sheet } from "../components/Sheet";
import { saveFavorites, type FavoriteArtist } from "../ports/favorites";
import { useTranslation } from "../ports/i18n";
import type { FavoritePick } from "../ports/recs";
import { TastePicker } from "./TastePicker";
import { markTasteAsked } from "./tasteAsked";
import styles from "./Favorites.module.css";

const ROWS = 5;
/** Fewer would leave the wave with too few songs to go round. */
const LEAST = 3;

export interface FavoritesSheetProps {
  open: boolean;
  /** The artists to start from; none when they are asked for the first time. */
  artists?: readonly FavoriteArtist[];
  text: string;
  /** What closing without a choice is called. */
  leave: string;
  onLeave(): void;
  onSaved(): void;
}

export function FavoritesSheet({ open, artists = [], text, leave, onLeave, onSaved }: FavoritesSheetProps): JSX.Element {
  const { t } = useTranslation();
  const start = async (picks: FavoritePick[]) => {
    if (!(await saveFavorites(picks))) return false;
    markTasteAsked();
    onSaved();
    return true;
  };
  return (
    <Sheet glass quiet={artists.length > 0} open={open} onClose={onLeave} title={t("ui.taste_ask.title")} actions={[{ label: leave, onClick: onLeave }]}>
      <p className={styles.text}>{text}</p>
      <TastePicker artists chosen={artists} least={LEAST} rows={ROWS} action={t("ui.taste_ask.use")} start={start} className={styles.picker} />
    </Sheet>
  );
}
