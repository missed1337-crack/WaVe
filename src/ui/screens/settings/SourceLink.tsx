import { useContext, type JSX } from "react";
import { Icon } from "../../icons/Icon";
import { useTranslation } from "../../ports/i18n";
import { openExternal } from "../../ports/system";
import { SearchQuery, SettingGroup } from "./controls";
import { REPOSITORY_URL } from "./repository";
import { matchesQuery } from "./sections";
import styles from "./sections.module.css";

export function SourceLink({ compact = false }: { compact?: boolean } = {}): JSX.Element | null {
  const { t } = useTranslation();
  const query = useContext(SearchQuery);
  if (!matchesQuery(query, ["ui.settings.source.title", "ui.settings.source.link"], ["GitHub", "WaVe"])) return null;
  if (compact) {
    return <a className={styles.agreementLink} href={REPOSITORY_URL} target="_blank" rel="noopener noreferrer"
      onClick={event => { event.preventDefault(); openExternal(REPOSITORY_URL); }}>
      {t("ui.settings.source.link")}
    </a>;
  }
  return (
    <SettingGroup label={t("ui.settings.source.title")}>
      <button type="button" className={styles.action} onClick={() => openExternal(REPOSITORY_URL)}>
        {t("ui.settings.source.link")}
        <Icon name="external" size={16} className={styles.actionIcon} />
      </button>
    </SettingGroup>
  );
}
