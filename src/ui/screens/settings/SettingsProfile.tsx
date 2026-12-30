import type { CSSProperties, JSX } from "react";
import { Avatar } from "../../account/Avatar";
import { useTier } from "../../beta/betaStore";
import { Icon } from "../../icons/Icon";
import plans from "../../plans/plans.module.css";
import { useTranslation } from "../../ports/i18n";
import { useSync } from "../../ports/sync";
import { goTo } from "../../shell/navigate";
import styles from "./Settings.module.css";

/** Whose settings these are; opens the profile. */
export function SettingsProfile({ onLeave }: { onLeave(): void }): JSX.Element {
  const { t } = useTranslation();
  const account = useSync()?.account ?? null;
  const tier = useTier();
  return (
    <button
      type="button"
      className={styles.profile}
      onClick={() => {
        onLeave();
        goTo("/profile");
      }}
    >
      <span className={tier ? plans.ringed : undefined} data-tier={tier ?? undefined} style={{ "--ring": "2.5px" } as CSSProperties}>
        <Avatar account={account} size={46} />
      </span>
      <span className={styles.who}>
        <b>{account?.user ?? t("ui.account.title")}</b>
        <span>{tier ? t(`ui.plans.${tier}.name`) : t("ui.settings.profile_line")}</span>
      </span>
      <Icon name="forward" size={16} />
    </button>
  );
}
