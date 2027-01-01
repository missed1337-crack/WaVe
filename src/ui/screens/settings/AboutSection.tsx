import { useContext, type JSX } from "react";
import { useTranslation } from "../../ports/i18n";
import { releaseName, useAppEdition, useAppVersion } from "../../ports/settings";
import waveLogo from "@/wave.png";
import { SearchQuery, SettingBlock, SettingGroup } from "./controls";
import { matchesQuery } from "./sections";
import styles from "./sections.module.css";
import { ComplaintsRow } from "./ComplaintsRow";
import { DonateLink } from "./DonateLink";
import { HelpLinks, ReleaseNotes } from "./HelpSheets";
import { ReleaseRows } from "./UpdateRows";
import { AppLinks } from "./AppLinks";
import { onWeb } from "../../ports/platform";
import { NuvoNotice } from "./NuvoNotice";
import { SourceLink } from "./SourceLink";
import { Icon } from "../../icons/Icon";
import { readPaper } from "../../legal/agreementStore";

// required by the AGPL section 7(b) term in NOTICE; a legal notice, so it is never translated
const ENGINE_CREDIT = "Visual engine by Denys Ziuziuk and contributors · nuvo.quest";
// AGPL section 5(d) keeps the copyright notice of the original code
const COPYRIGHT = "© 2026 Denys Ziuziuk · © 2026 missed";

const PAPERS = [
  ["agreement", "ui.agreement.title"],
  ["legal", "ui.agreement.legal"],
  ["privacy", "ui.agreement.privacy"],
] as const;

export function AboutSection(): JSX.Element {
  const { t, locale } = useTranslation();
  const version = useAppVersion();
  const edition = useAppEdition();
  const query = useContext(SearchQuery);

  return (
    <>
      {matchesQuery(query, ["settings.about.nuvo", "settings.about.tagline"], [version, releaseName(version), "missed", "@devmode_wtf"]) ? (
        <div className={styles.about}>
          <img data-wave-logo="" src={waveLogo} alt="" width={56} height={56} className={styles.aboutLogo} draggable={false} />
          <div className={styles.aboutText}>
            <span className={styles.aboutName}>{t("settings.about.nuvo")}</span>
            <span className={styles.version}>
              {releaseName(version)} · {locale === "ru" ? "сборка" : "build"} {version}
              {edition ? " · " + t(`settings.about.edition_${edition}`) : ""}
            </span>
            <span className={styles.edition}>{t("settings.about.developer")} · missed|@devmode_wtf</span>
          </div>
        </div>
      ) : null}
      {/* on the website the download buttons come right after it */}
      <NuvoNotice />
      {onWeb ? <AppLinks /> : null}
      <SettingGroup label={t("settings.page.help")}>
        <HelpLinks />
        <DonateLink />
        {PAPERS.map(([paper, title]) =>
          matchesQuery(query, [title]) ? (
            <button key={paper} type="button" className={styles.action} onClick={() => readPaper(paper)}>
              {t(title)}
              <Icon name="forward" size={16} className={styles.actionIcon} />
            </button>
          ) : null,
        )}
        <ComplaintsRow />
      </SettingGroup>
      <details className={styles.agreement}>
        <summary>{locale === "ru" ? "Лицензия" : "Licence"}</summary>
        <p>{locale === "ru"
          ? "Использование, изменение и распространение кода регулирует лицензия GNU AGPL v3 и условия из NOTICE. Автор WaVe — missed | @devmode_wtf."
          : "Use, modification and distribution of the code are governed by the GNU AGPL v3 and the terms in NOTICE. WaVe is made by missed | @devmode_wtf."}</p>
        <p>{COPYRIGHT}<br />{ENGINE_CREDIT}</p>
        <SourceLink compact />
      </details>
    </>
  );
}

export function UpdatesSection(): JSX.Element {
  const { t } = useTranslation();
  const version = useAppVersion();

  return (
    <>
      <SettingGroup>
        <ReleaseRows />
      </SettingGroup>
      <SettingGroup label={t("ui.settings.whats_new.title", { version: releaseName(version) })}>
        <SettingBlock title={t("ui.settings.whats_new.link")} titleKey="ui.settings.whats_new.link" headless>
          <ReleaseNotes version={version} />
        </SettingBlock>
      </SettingGroup>
    </>
  );
}
