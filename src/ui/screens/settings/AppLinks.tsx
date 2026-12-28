import { useEffect, useState, type JSX } from "react";
import { Icon } from "../../icons/Icon";
import { useTranslation } from "../../ports/i18n";
import { openExternal } from "../../ports/system";
import { SettingGroup } from "./controls";
import styles from "./sections.module.css";

const APPS = [
  { name: "Windows", file: "DotMatrix-Setup.exe" },
  { name: "Android", file: "Android-universal.apk" },
];

/** The website offers the apps that lie beside it on the server. */
export function AppLinks(): JSX.Element | null {
  const { locale } = useTranslation();
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    fetch("/releases/latest.json")
      .then((response) => (response.ok ? (response.json() as Promise<{ version?: unknown }>) : null))
      .then((latest) => {
        if (typeof latest?.version === "string" && /^\d+\.\d+\.\d+$/.test(latest.version)) setVersion(latest.version);
      })
      .catch(() => undefined);
  }, []);
  if (!version) return null;
  return (
    <SettingGroup label={locale === "ru" ? "Приложения WaVe" : "WaVe apps"}>
      {APPS.map((app) => (
        <button key={app.name} type="button" className={styles.action} onClick={() => openExternal(`${location.origin}/releases/WaVe-${version}-${app.file}`)}>
          {(locale === "ru" ? "Скачать для " : "Download for ") + app.name}
          <Icon name="download" size={16} className={styles.actionIcon} />
        </button>
      ))}
    </SettingGroup>
  );
}
