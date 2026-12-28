import type { JSX } from "react";
import { useTranslation } from "../../ports/i18n";
import { openExternal } from "../../ports/system";
import styles from "./sections.module.css";

const NUVO_URL = "https://nuvo.quest";

/** AGPL section 5(a): a prominent notice that this is a modified version, with a date. It stays in plain sight. */
export function NuvoNotice(): JSX.Element {
  const { locale } = useTranslation();
  const link = (
    <a
      className={styles.noticeLink}
      href={NUVO_URL}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(event) => {
        event.preventDefault();
        openExternal(NUVO_URL);
      }}
    >
      Nuvo
    </a>
  );
  return (
    <p className={styles.notice}>
      {locale === "ru" ? (
        <>WaVe — это модифицированная версия {link} от Denys Ziuziuk, изменённая с декабря 2026 года.</>
      ) : (
        <>WaVe is a modified version of {link} by Denys Ziuziuk, changed since December 2026.</>
      )}
    </p>
  );
}
