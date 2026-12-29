import { useState, type JSX } from "react";
import { Button } from "../components/Button";
import { Cover } from "../components/Cover";
import { useFavorites } from "../ports/favorites";
import { useTranslation } from "../ports/i18n";
import { FavoritesSheet } from "./FavoritesSheet";
import styles from "./Favorites.module.css";

/** Changes the favourite artists for the whole account. */
export function FavoritesEditor({ open, close }: { open: boolean; close(): void }): JSX.Element {
  const { t } = useTranslation();
  const artists = useFavorites();
  return (
    <FavoritesSheet
      open={open && artists !== null}
      artists={artists ?? []}
      text={t("ui.taste_ask.edit_text")}
      leave={t("ui.waveOptions.cancel")}
      onLeave={close}
      onSaved={close}
    />
  );
}

/** The list on the wave's page in Settings. */
export function FavoritesList(): JSX.Element {
  const { t } = useTranslation();
  const artists = useFavorites();
  const [editing, setEditing] = useState(false);
  return (
    <div className={styles.list}>
      {artists?.length ? (
        <ul className={styles.artists}>
          {artists.map((artist) => (
            <li key={artist.id}>
              <Cover src={artist.cover} size={28} shape="circle" />
              <span>{artist.title}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.none}>{t("ui.taste_ask.none")}</p>
      )}
      <Button variant="secondary" disabled={artists === null} onClick={() => setEditing(true)}>
        {t(artists?.length ? "ui.taste_ask.edit" : "ui.taste_ask.choose")}
      </Button>
      <FavoritesEditor open={editing} close={() => setEditing(false)} />
    </div>
  );
}
