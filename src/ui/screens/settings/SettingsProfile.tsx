import type { JSX } from "react";
import { Avatar } from "../../account/Avatar";
import { Icon } from "../../icons/Icon";
import { useTranslation } from "../../ports/i18n";
import { useSync } from "../../ports/sync";
import { goTo } from "../../shell/navigate";
import styles from "./Settings.module.css";

/** Whose settings these are; opens the profile. */
export function SettingsProfile({ onLeave }: { onLeave(): void }): JSX.Element {
  const { t } = useTranslation();
  const account = useSync()?.account ?? null;
  return (
    <button
      type="button"
      className={styles.profile}
      onClick={() => {
        onLeave();
        goTo("/profile");
      }}
    >
      <Avatar account={account} size={46} />
      <span className={styles.who}>
        <b>{account?.user ?? t("ui.account.title")}</b>
        <span>{t("ui.settings.profile_line")}</span>
      </span>
      <Icon name="forward" size={16} />
    </button>
  );
}
