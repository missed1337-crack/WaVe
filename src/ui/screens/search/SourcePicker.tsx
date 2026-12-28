import { useState } from "react";
import { Menu, type MenuItem } from "../../components/Menu";
import { Icon } from "../../icons/Icon";
import { useTranslation } from "../../ports/i18n";
import { SEARCH_SOURCES, type SearchSource } from "./searchModel";
import styles from "./Search.module.css";

const icons = { all: "filter", youtube: "youtube", soundcloud: "soundcloud" } as const;

export function SourcePicker({ source, onChange, compact = false, showName = false }: {
  source: SearchSource;
  onChange: (source: SearchSource) => void;
  compact?: boolean;
  showName?: boolean;
}) {
  const { t } = useTranslation();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const name = t(`ui.search.source_${source}`);
  const label = t("ui.search.sources") + ": " + name;
  const items: MenuItem[] = SEARCH_SOURCES.map(id => ({
    label: t(`ui.search.source_${id}`),
    icon: id === source ? "check" : undefined,
    onSelect: () => onChange(id),
  }));
  return (
    <>
      <button
        type="button"
        className={styles.sourceButton}
        data-compact={compact ? "" : undefined}
        data-chosen={source === "all" ? undefined : ""}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        aria-label={label}
        title={label}
        onClick={event => setAnchor(event.currentTarget)}
      >
        <Icon name={icons[source]} size={18} />
        {showName && name}
        <Icon name="chevron-down" size={14} />
      </button>
      <Menu open={!!anchor} anchor={anchor} onClose={() => setAnchor(null)} items={items} className={styles.sourceMenu} />
    </>
  );
}
