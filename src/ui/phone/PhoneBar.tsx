import type { JSX } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Avatar } from "../account/Avatar";
import { useSync } from "../ports/sync";
import { Icon } from "../icons/Icon";
import { useTranslation } from "../ports/i18n";
import { useModalStore } from "../ports/navigation";
import { goBack, isTabRoute } from "./back";
import styles from "./phone.module.css";

export function PhoneBar(): JSX.Element {
  const account = useSync()?.account;
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const openSettings = useModalStore((state) => state.openSettings);
  return (
    <header className={styles.bar}>
      {isTabRoute(pathname) ? (
        <button type="button" className={styles.brand} aria-label={t("ui.account.title")} onClick={() => navigate("/profile")}>
          <Avatar account={account ?? null} size={34} />
        </button>
      ) : (
        <button type="button" className={styles.barButton} aria-label={t("ui.nav.back")} onClick={() => goBack(navigate, pathname)}>
          <Icon name="back" size={24} />
        </button>
      )}
      <span className={styles.barEnd}>
        <button type="button" className={styles.barButton} aria-label={t("ui.nav.settings")} onClick={openSettings}>
          <Icon name="settings" size={24} />
        </button>
      </span>
    </header>
  );
}
