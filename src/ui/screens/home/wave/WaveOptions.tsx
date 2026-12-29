import { useState, useEffect } from "react";
import { useSearchArtists } from "../../../ports/search";
import { Icon } from "../../../icons/Icon";
import { Sheet } from "../../../components/Sheet";
import { useTranslation } from "../../../ports/i18n";
import { chosenWave, FRESH_SHARES, waveTuning, type WaveMode, type Tuning } from "../../../ports/recs";
import { SettingGroup } from "../../settings/controls";
import { FavoritesList } from "../../../recs/Favorites";
import { useWaveStyles } from "./useWaveStyles";
import styles from "./WaveHero.module.css";

export const saveTuning = (draft: Tuning) => localStorage.setItem("nuvo.wave.tuning", JSON.stringify(draft));

export function WaveSettings() {
  const { t } = useTranslation();
  const [mode, setMode] = useState(chosenWave);
  const [tuning, setTuning] = useState<Tuning>(waveTuning);
  const change = (next: Tuning) => {
    saveTuning(next);
    setTuning(next);
  };
  const select = (next: WaveMode) => {
    localStorage.setItem("nuvo.wave.mode", next);
    setMode(next);
    window.dispatchEvent(new Event("nuvo-wave-mode"));
  };
  return (
    <>
      <SettingGroup label={t("ui.waveOptions.onHome")}>
        <div className={styles.page}>
          <div className={styles.choices}>
            {(["mine", "new"] as const).map((item) => (
              <button type="button" key={item} aria-pressed={mode === item} onClick={() => select(item)}>
                {t(item === "mine" ? "ui.home.wave.mine.tab" : "ui.waveOptions.newMode")}
              </button>
            ))}
          </div>
        </div>
      </SettingGroup>
      <SettingGroup label={t("ui.taste_ask.title")}>
        <FavoritesList />
      </SettingGroup>
      <SettingGroup label={t("ui.waveOptions.title")}>
        <div className={styles.page}>
          <WaveFields mode={mode} draft={tuning} change={change} withStyles />
        </div>
      </SettingGroup>
    </>
  );
}

export function WaveOptions({ open = true, close, listen, mode }: { open?: boolean; close(): void; listen(): void; mode: WaveMode }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<Tuning>(waveTuning);
  useEffect(() => { if (open) setDraft(waveTuning()); }, [open]);
  return (
    <Sheet
      open={open}
      glass
      quiet
      onClose={close}
      title={t("ui.waveOptions.title")}
      actions={[
        { label: t("ui.waveOptions.cancel"), onClick: close },
        {
          label: t("ui.home.wave.play"),
          primary: true,
          onClick: () => {
            saveTuning({ ...draft, own: draft.own?.trim() || undefined });
            close();
            listen();
          },
        },
      ]}
    >
      <WaveFields mode={mode} draft={draft} change={setDraft} />
    </Sheet>
  );
}

/** Discovery and artists of the wave: in the sheet on Home and, with the styles, on its page in Settings. */
function WaveFields({ mode, draft, change, withStyles = false }: { mode: WaveMode; draft: Tuning; change(next: Tuning): void; withStyles?: boolean }) {
  const { t } = useTranslation();
  const { taste, styles: genres } = useWaveStyles();
  const pick = (artists: string[], style?: string) => change({ ...draft, artists: artists.slice(0, 24), style, own: undefined });
  const clear = (
    <button type="button" aria-pressed={!draft.artists.length && !draft.own} onClick={() => pick([])}>
      {t("ui.waveOptions.auto")}
    </button>
  );
  const [query, setQuery] = useState("");
  const input = query.trim();
  const selected = draft.style ? [] : draft.artists;
  const { artists, hasLoaded, loading } = useSearchArtists(input, { limit: 6 });
  const candidates = input
    ? [
        ...taste.map((row) => row.name).filter((name) => name.toLowerCase().includes(input.toLowerCase())),
        ...(hasLoaded ? artists.flatMap((item) => (item.kind === "artist" ? [item.name] : [])) : []),
      ]
    : [];
  const seen = new Set(selected.map((name) => name.toLowerCase()));
  const names = candidates
    .filter((name) => {
      if (seen.has(name.toLowerCase())) return false;
      seen.add(name.toLowerCase());
      return true;
    })
    .slice(0, 6);
  const add = (name: string) => {
    if (!name || selected.length >= 24 || selected.some((a) => a.toLowerCase() === name.toLowerCase())) return;
    pick([...selected, name]);
    setQuery("");
  };
  return (
    <div className={styles.options}>
      <h3>{t("ui.waveOptions.own")}</h3>
      <label className={styles.artistField} data-on={draft.own ? "" : undefined}>
        <Icon name="edit" size={18} />
        <input
          type="text"
          autoComplete="off"
          maxLength={100}
          aria-label={t("ui.waveOptions.own")}
          placeholder={t("ui.waveOptions.ownExample")}
          value={draft.own ?? ""}
          onChange={(event) => change({ ...draft, artists: [], style: undefined, own: event.currentTarget.value || undefined })}
        />
        {draft.own && (
          <button type="button" aria-label={t("ui.waveOptions.ownClear")} onClick={() => pick([])}>
            ×
          </button>
        )}
      </label>
      <p className={styles.hint}>{t("ui.waveOptions.ownHint")}</p>
      {withStyles && genres.length > 0 && (
        <>
          <h3>{t("ui.waveOptions.style")}</h3>
          <div className={styles.genreArc}>
            {clear}
            {genres.map((g) => (
              <button type="button" key={g.name} aria-pressed={draft.style === g.name} onClick={() => pick(g.artists, g.name)}>
                <span>
                  {draft.style === g.name ? <Icon name="check" size={16} /> : null}
                  {g.name}
                </span>
                <small>{g.percent}%</small>
              </button>
            ))}
          </div>
        </>
      )}
      {mode === "mine" && (
        <>
          <h3>{t("ui.waveOptions.fresh")}</h3>
          <div className={styles.fresh}>
            {FRESH_SHARES.map((value, i) => (
              <button type="button" key={i} aria-pressed={draft.fresh === value} onClick={() => change({ ...draft, fresh: value })}>
                {[t("ui.waveOptions.familiar"), t("ui.waveOptions.balance"), t("ui.waveOptions.more")][i]}
                <small>{[t("ui.waveOptions.ten"), t("ui.waveOptions.rhythm"), t("ui.waveOptions.seventy")][i]}</small>
              </button>
            ))}
          </div>
        </>
      )}
      <h3>{t("ui.waveOptions.artists")}</h3>
      {selected.length > 0 && (
        <div className={styles.choices}>
          {selected.map((name) => (
            <button
              key={name}
              type="button"
              className={styles.picked}
              aria-label={t("ui.waveOptions.remove") + " " + name}
              onClick={() => pick(selected.filter((a) => a !== name))}
            >
              {name}
              <span aria-hidden="true">×</span>
            </button>
          ))}
        </div>
      )}
      {selected.length < 24 ? (
        <>
          <label className={styles.artistField}>
            <Icon name="search" size={18} />
            <input
              type="text"
              autoComplete="off"
              maxLength={100}
              aria-label={t("ui.waveOptions.find")}
              placeholder={t("ui.waveOptions.find")}
              value={query}
              onChange={(event) => setQuery(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  add(names.find((name) => name.toLowerCase() === input.toLowerCase()) ?? input);
                }
              }}
            />
            {input && (
              <button
                type="button"
                aria-label={t("ui.waveOptions.add")}
                onClick={() => add(names.find((name) => name.toLowerCase() === input.toLowerCase()) ?? input)}
              >
                +
              </button>
            )}
          </label>
          {input && (
            <div className={styles.matches} aria-busy={loading}>
              {names.map((name) => (
                <button type="button" key={name} onClick={() => add(name)}>
                  {name}
                  <span aria-hidden="true">+</span>
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <small>24 / 24</small>
      )}
    </div>
  );
}
