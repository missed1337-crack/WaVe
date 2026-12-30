import { useEffect, useMemo, useRef, useState, type JSX, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { LAYER_ATTRIBUTE, pushLayer, trapTab, usePresence } from "../../components/layers";
import { Lens } from "../../components/Lens";
import { Icon } from "../../icons/Icon";
import { loadAllLocales, useTranslation } from "../../ports/i18n";
import { useModalStore } from "../../ports/navigation";
import { phone } from "../../ports/platform";
import { AboutSection, UpdatesSection } from "./AboutSection";
import { LanguageSection, ThemeSection } from "./AppearanceSection";
import { SearchQuery } from "./controls";
import { BackgroundSection, MotionSection, PlayerSection } from "./CustomizationSection";
import { DiscordSection } from "./DiscordSection";
import { FontsGroup } from "./FontsGroup";
import { LastfmSection } from "./LastfmSection";
import { ListenBrainzSection } from "./ListenBrainzSection";
import { NetworkSection } from "./NetworkSection";
import { NotchSection } from "./NotchSection";
import { BetweenSongsSection, LyricsSection, PlaybackSection, StartupSection } from "./PlaybackSection";
import { PrivacySection } from "./PrivacySection";
import { ClearGlyph, SectionTile } from "./SectionIcon";
import { SettingsProfile } from "./SettingsProfile";
import { matchesQuery, matchingSections, sectionFromParam, SECTION_GROUPS, SECTION_ORDER, SECTIONS, type SectionId } from "./sections";
import { ShortcutsSection } from "./ShortcutsSection";
import { SoundSection, SpatialSection } from "./SoundSection";
import { StorageSection } from "./StorageSection";
import { ToolsGroup } from "./ToolsGroup";
import { BringMusic } from "../home/ColdStart";
import { WaveSettings } from "../home/wave/WaveOptions";
import { YoutubeSection } from "./YoutubeSection";
import styles from "./Settings.module.css";

const CONTENT: Record<SectionId, () => JSX.Element | null> = {
  Wave: WaveSettings,
  Import: BringMusic,
  Language: LanguageSection,
  Startup: StartupSection,
  Updates: UpdatesSection,
  Playback: PlaybackSection,
  BetweenSongs: BetweenSongsSection,
  Sound: SoundSection,
  Spatial: SpatialSection,
  Lyrics: LyricsSection,
  Theme: ThemeSection,
  Fonts: FontsGroup,
  Background: BackgroundSection,
  Player: PlayerSection,
  Motion: MotionSection,
  Notch: NotchSection,
  Shortcuts: ShortcutsSection,
  Youtube: YoutubeSection,
  Lastfm: LastfmSection,
  Listenbrainz: ListenBrainzSection,
  Discord: DiscordSection,
  Privacy: PrivacySection,
  Storage: StorageSection,
  Network: NetworkSection,
  Tools: ToolsGroup,
  About: AboutSection,
};

export function Settings(): JSX.Element | null {
  const { t } = useTranslation();
  const open = useModalStore((state) => state.settingsOpen);
  const requested = useModalStore((state) => state.settingsSection);
  const focus = useModalStore((state) => state.settingsFocus);
  const closeSettings = useModalStore((state) => state.closeSettings);
  const phase = usePresence(open);
  const panelRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const [chosen, setChosen] = useState<SectionId>("Language");
  const [query, setQuery] = useState("");
  // a phone shows the list first and one section at a time
  const [inside, setInside] = useState(false);

  const [adopted, setAdopted] = useState<string | null>(null);
  const wanted = open ? `${requested ?? ""}|${focus ?? ""}` : null;
  if (wanted !== adopted) {
    setAdopted(wanted);
    const id = sectionFromParam(open ? requested : null);
    setInside(id !== null);
    if (id) {
      setChosen(id);
      setQuery("");
    }
  }

  const close = () => {
    setQuery("");
    closeSettings();
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const pop = pushLayer(() => closeRef.current());
    return () => {
      pop();
      previous?.focus({ preventScroll: true });
    };
  }, [open]);

  const paged = phone && open && inside;
  useEffect(() => (paged ? pushLayer(() => setInside(false)) : undefined), [paged]);

  // Runs after the layer effect, so the focus it restores on close is the one from before opening
  useEffect(() => {
    if (open && !phone) navRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true });
  }, [open, adopted]);

  useEffect(() => {
    if (open) void loadAllLocales();
  }, [open]);

  useEffect(() => {
    if (!open || !focus) return;
    const row = panelRef.current?.querySelector<HTMLElement>(`[data-setting="${CSS.escape(focus)}"]`);
    if (!row) return;
    row.scrollIntoView({ block: "center" });
    row.dataset.found = "";
    const timer = setTimeout(() => delete row.dataset.found, 1600);
    return () => {
      clearTimeout(timer);
      delete row.dataset.found;
    };
  }, [open, adopted, focus]);

  const searching = query.trim() !== "";
  const matches = useMemo(() => (searching ? matchingSections(query) : null), [searching, query]);
  const groups = SECTION_GROUPS.map((group) => ({ ...group, ids: matches ? group.ids.filter((id) => matches.has(id)) : group.ids })).filter(
    (group) => group.ids.length > 0,
  );
  const active = matches && !matches.has(chosen) ? (SECTION_ORDER.find((id) => matches.has(id)) ?? chosen) : chosen;
  const visible = groups.flatMap((group) => group.ids);
  const rowQuery = matchesQuery(query, [SECTIONS[active].labelKey, SECTIONS[active].descKey, SECTIONS[active].findKey]) ? "" : query;

  const onNavKey = (event: KeyboardEvent<HTMLElement>) => {
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (step === 0 || visible.length === 0) return;
    event.preventDefault();
    const next = visible[(visible.indexOf(active) + step + visible.length) % visible.length];
    setChosen(next);
    navRef.current?.querySelector<HTMLElement>(`[data-section="${next}"]`)?.focus();
  };

  if (phase === null) return null;
  const Content = CONTENT[active];

  return createPortal(
    <div className={styles.layer} data-state={phase} {...{ [LAYER_ATTRIBUTE]: "" }}>
      <div className={styles.backdrop} data-state={phase} onClick={close} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className={styles.panel}
        data-zone="settings"
        data-state={phase}
        data-inside={inside ? "" : undefined}
        onKeyDown={(event) => trapTab(event, event.currentTarget)}
      >
        <aside className={styles.aside}>
          {phone ? (
            <div className={styles.phoneHead}>
              <button type="button" className={styles.phoneBack} aria-label={t("common.close")} onClick={close}>
                <Icon name="back" size={24} />
              </button>
              <h2 className={styles.phoneTitle}>{t("settings.title")}</h2>
            </div>
          ) : null}
          <SettingsProfile onLeave={close} />
          <label className={styles.searchWrap}>
            <Icon name="search" size={16} />
            <input
              type="text"
              value={query}
              placeholder={t("settings.search_placeholder")}
              aria-label={t("settings.search_placeholder")}
              className={styles.search}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query ? (
              <button type="button" className={styles.clear} aria-label={t("ui.clear")} onClick={() => setQuery("")}>
                <ClearGlyph />
              </button>
            ) : null}
          </label>

          <nav
            ref={navRef}
            className={`${styles.nav} n-scroll`}
            role="tablist"
            aria-orientation="vertical"
            aria-label={t("settings.title")}
            onKeyDown={onNavKey}
          >
            {groups.length === 0 ? (
              <p className={styles.noMatch}>{t("ui.settings.no_match", { query: query.trim() })}</p>
            ) : (
              groups.map((group) => (
                <div key={group.ids[0]} className={styles.group}>
                  {group.labelKey ? <p className={styles.groupLabel}>{t(group.labelKey)}</p> : null}
                  <div className={styles.groupItems}>
                    {group.ids.map((id) => (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        data-section={id}
                        aria-selected={id === active}
                        tabIndex={id === active ? 0 : -1}
                        className={styles.item}
                        onClick={() => {
                          setChosen(id);
                          setInside(true);
                        }}
                      >
                        {id === active && !phone ? <Lens group="settings-section" value={active} radius={16} /> : null}
                        <SectionTile id={id} className={styles.tile} />
                        <span className={styles.itemLabel}>{t(SECTIONS[id].labelKey)}</span>
                        {phone ? <Icon name="forward" size={16} /> : null}
                      </button>
                    ))}
                  </div>
                </div>
              ))
            )}
          </nav>
        </aside>

        <div className={styles.main}>
          <div key={active} className={`${styles.body} n-scroll`} role="tabpanel" aria-labelledby="settings-title">
            <header className={styles.head}>
              {phone ? (
                <button type="button" className={styles.phoneBack} aria-label={t("ui.nav.back")} onClick={() => setInside(false)}>
                  <Icon name="back" size={24} />
                </button>
              ) : null}
              <SectionTile id={active} className={`${styles.tile} ${styles.large}`} />
              <h2 id="settings-title" className={styles.title}>
                {t(SECTIONS[active].labelKey)}
              </h2>
              <p className={styles.description}>{t(SECTIONS[active].descKey)}</p>
            </header>
            <SearchQuery.Provider value={rowQuery}>
              <div className={styles.pane}>
                <Content />
              </div>
            </SearchQuery.Provider>
          </div>
          <button type="button" className={styles.close} aria-label={t("common.close")} onClick={close}>
            <Icon name="close" size={18} />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
