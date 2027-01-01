import { useContext, type JSX } from "react";
import { useToastStore } from "../../feedback/toastStore";
import { COMPLAINTS } from "../../free/freeState";
import { Icon } from "../../icons/Icon";
import { useTranslation } from "../../ports/i18n";
import { SearchQuery } from "./controls";
import { matchesQuery } from "./sections";
import styles from "./sections.module.css";

/** Where rights holders write. A press copies the address: not every device has a mail program to open. */
export function ComplaintsRow(): JSX.Element | null {
  const { t } = useTranslation();
  if (!matchesQuery(useContext(SearchQuery), ["ui.settings.complaints"], [COMPLAINTS])) return null;
  const copy = () =>
    void navigator.clipboard.writeText(COMPLAINTS).then(
      () => useToastStore.getState().show({ message: t("ui.settings.complaints_copied") }),
      () => undefined,
    );
  return (
    <button type="button" className={styles.action} onClick={copy}>
      {t("ui.settings.complaints")}
      <span className={styles.complaints}>
        {COMPLAINTS}
        <Icon name="copy" size={16} className={styles.actionIcon} />
      </span>
    </button>
  );
}
