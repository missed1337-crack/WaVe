import { Icon } from "../icons/Icon";
import { idKind } from "../ports/player";
import { useCustomizationStore } from "../ports/settings";
import { useTranslation } from "../ports/i18n";
export function SourceMark({ id, source }: { id: string; source?: string | null }) {
  const enabled = useCustomizationStore((s) => s.showSource);
  const { t } = useTranslation();
  if (!enabled) return null;
  if (source === null) return <span aria-hidden="true" style={{ display: "inline-block", width: 21 }} />;
  const kind = source === "cache" || source === undefined ? idKind(id) : source.toLowerCase();
  const sc = kind === "soundcloud",
    yt = kind === "youtube";
  if (!sc && !yt && !kind.startsWith("local")) return null;
  return (
    <span
      role="img"
      aria-label={sc ? "SoundCloud" : yt ? "YouTube" : t("ui.waveOptions.file")}
      style={{ display: "inline-flex", verticalAlign: "middle", marginRight: 5, color: sc ? "#ff7326" : yt ? "#ff4141" : "var(--n-accent)" }}
    >
      <Icon name={sc ? "soundcloud" : yt ? "youtube" : "folder"} size={16} />
    </span>
  );
}
