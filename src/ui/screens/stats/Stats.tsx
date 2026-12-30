import { phone } from "../../ports/platform";
import { useEffect, useMemo, useRef, useState, type JSX } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "../../components/Button";
import { EmptyState } from "../../components/EmptyState";
import { Enter } from "../../components/Enter";
import { Lens } from "../../components/Lens";
import { Menu, type MenuItem } from "../../components/Menu";
import { Popover } from "../../components/Popover";
import { Sheet } from "../../components/Sheet";
import { useToastStore } from "../../feedback/toastStore";
import { Icon } from "../../icons/Icon";
import type { IconName } from "../../icons";
import { useFoundCover } from "../../ports/foundCover";
import { useCoverSrc } from "../../ports/covers";
import { ShareSheet } from "../../account/ShareSheet";
import { usePageBackdrop } from "../../ports/backdrop";
import { sharePlays, syncErrorKey, useSync } from "../../ports/sync";
import { useTranslation, type TFunction } from "../../ports/i18n";
import { playlistHref } from "../../app/hrefs";
import {
  deleteStats,
  exportStats,
  rowTrack,
  useStatsOverview,
  useStatsPaused,
  type StatsDays,
  type StatsOverview,
  type StatsRow,
  type StatsShare,
} from "../../ports/stats";
import { navigateWithTransition } from "../../shell/navigate";
import look from "../look.module.css";
import { Amount, BarChart, Calendar, Clock, Readout, Ring, Section, ShareRows, type BarItem, type ShareItem } from "./charts";
import { artistHref, GroupRows, SongRows, trackHref } from "./StatsRows";
import {
  addDays,
  buckets,
  change,
  dayProfile,
  filled,
  formatDay,
  formatInstant,
  formatTime,
  fullness,
  isoDate,
  MIN_CALENDAR_DAYS,
  MIN_CHART_BUCKETS,
  MIN_CHART_DAYS,
  parseRange,
  peakIndex,
  RANGE_KEYS,
  rangeDays,
  weekdays,
  type RangeKey,
} from "./statsModel";
import { SongCover } from "./SongCover";
import styles from "./Stats.module.css";

const TOP_SHOWN = 10;
const SIDE_SHOWN = 5;

type TopKind = "tracks" | "artists" | "albums" | "playlists" | "genres";
const TOP_KINDS: readonly TopKind[] = ["tracks", "artists", "albums", "playlists", "genres"];

function percentChange(delta: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: "percent", signDisplay: "exceptZero" }).format(delta / 100);
}

const count = (value: number, locale: string) => value.toLocaleString(locale);

function Delta({ now, before }: { now: number; before: number | undefined }): JSX.Element | null {
  const { locale } = useTranslation();
  const delta = change(now, before);
  if (!delta) return null;
  return (
    <span className={styles.delta}>
      <Icon name={delta > 0 ? "chevron-up" : "chevron-down"} size={16} />
      {percentChange(delta, locale)}
    </span>
  );
}

function Figure({ value, label, icon, delta }: { value: string; label: string; icon?: IconName; delta?: JSX.Element | null }): JSX.Element {
  return (
    <div className={styles.figure}>
      {icon || delta ? (
        <span className={styles.figureHead}>
          {icon ? <Icon name={icon} size={18} /> : null}
          {delta}
        </span>
      ) : null}
      <span className={styles.figureValue}>
        <Amount text={value} />
      </span>
      <span className={styles.figureLabel}>{label}</span>
    </div>
  );
}

function leadText(key: RangeKey, stats: StatsOverview, t: TFunction, locale: string): string {
  if (key === "all") return t("ui.stats.lead_all", { date: stats.range.from ? formatDay(stats.range.from, locale, true) : "" });
  if (key === "custom")
    return t("ui.stats.lead_custom", { from: formatDay(stats.range.from ?? "", locale, true), to: formatDay(stats.range.to, locale, true) });
  return t(`ui.stats.lead_${key}`);
}

function story(stats: StatsOverview, t: TFunction): string | null {
  if (filled(stats.byHour) < MIN_CHART_BUCKETS) return null;
  const part = dayProfile(stats.byHour).reduce((best, item) => (item.share > best.share ? item : best)).part;
  const when = t(`ui.stats.part.${part}.when`);
  if (filled(stats.byWeekday) < MIN_CHART_BUCKETS) return t("ui.stats.story_part", { when });
  return t("ui.stats.story", { when, day: t(`ui.stats.on_day.${peakIndex(stats.byWeekday)}`) });
}

function Lead({ stats, range }: { stats: StatsOverview; range: RangeKey }): JSX.Element {
  const { t, locale } = useTranslation();
  const top = stats.top.tracks[0];
  const delta = change(stats.totals.listenedMs, stats.previous?.listenedMs);
  const sentence = story(stats, t);
  const track = top ? rowTrack(top.track) : null;
  const navigate = useNavigate();
  const glow = useCoverSrc(useFoundCover(top?.id, top?.coverUrl) || undefined, 96);
  return (
    <div className={styles.lead}>
      {glow ? <img className={styles.leadGlow} src={glow} alt="" aria-hidden="true" /> : null}
      <div className={styles.leadText}>
        <p className={styles.leadNumber} data-testid="stats-lead">
          <Amount text={formatTime(stats.totals.listenedMs, t)} />
        </p>
        <p className={styles.leadLine}>{leadText(range, stats, t, locale)}</p>
        {delta ? <p className={styles.leadDelta}>{t("ui.stats.vs_previous", { delta: percentChange(delta, locale) })}</p> : null}
        {sentence ? <p className={styles.leadStory}>{sentence}</p> : null}
        {top && track ? (
          <button type="button" className={styles.leadSong} onClick={() => navigateWithTransition(navigate, trackHref(top.id))}>
            <SongCover id={top.id} src={top.coverUrl} size={52} radius={13} />
            <span className={styles.leadSongText}>
              <span className={styles.leadSongLabel}>{t("ui.stats.most_played")}</span>
              <span className={styles.leadSongTitle}>{top.title}</span>
              <span className={styles.leadSongLabel}>{t("ui.stats.plays", { count: top.plays })}</span>
            </span>
            <Icon name="forward" size={16} />
          </button>
        ) : null}
      </div>
      <Rhythm stats={stats} />
    </div>
  );
}

function Figures({ stats }: { stats: StatsOverview }): JSX.Element {
  const { t, locale } = useTranslation();
  const { totals, previous } = stats;
  return (
    <div className={styles.figures}>
      <Figure value={count(totals.plays, locale)} icon="play" label={t("ui.stats.label_plays")} delta={<Delta now={totals.plays} before={previous?.plays} />} />
      <Figure value={count(totals.tracks, locale)} icon="track" label={t("ui.stats.label_tracks")} delta={<Delta now={totals.tracks} before={previous?.tracks} />} />
      <Figure value={count(totals.artists, locale)} icon="artist" label={t("ui.stats.label_artists")} delta={<Delta now={totals.artists} before={previous?.artists} />} />
      <Figure value={count(totals.albums, locale)} icon="album" label={t("ui.stats.label_albums")} delta={<Delta now={totals.albums} before={previous?.albums} />} />
      <Figure
        value={count(totals.activeDays, locale)}
        icon="stats"
        label={t("ui.stats.label_active_days")}
        delta={<Delta now={totals.activeDays} before={previous?.activeDays} />}
      />
      <Figure icon="repeat" value={t("ui.stats.days", { count: stats.currentStreak })} label={t("ui.stats.label_streak", { best: stats.longestStreak.days })} />
    </div>
  );
}

function Rhythm({ stats }: { stats: StatsOverview }): JSX.Element | null {
  const { t, locale } = useTranslation();
  const [hover, setHover] = useState<BarItem | null>(null);
  const items = useMemo(
    () =>
      stats.range.from
        ? buckets(stats.days, stats.range.from, stats.range.to, locale).map((bucket) => ({
            key: bucket.key,
            label: bucket.label,
            title: bucket.title,
            value: bucket.listenedMs,
            plays: bucket.plays,
          }))
        : [],
    [stats.days, stats.range.from, stats.range.to, locale],
  );
  if (stats.days.length < MIN_CHART_DAYS) return null;
  const shown = hover ?? items[peakIndex(items.map((item) => item.value))];
  return (
    <Section
      plain
      id="rhythm"
      title={t("ui.stats.rhythm")}
      aside={
        <Readout value={formatTime(shown.value, t)} note={`${shown.title} · ${t("ui.stats.plays", { count: shown.plays ?? 0 })}`} />
      }
    >
      <BarChart items={items} label={t("ui.stats.rhythm")} onHover={setHover} />
    </Section>
  );
}

function When({ stats }: { stats: StatsOverview }): JSX.Element | null {
  const { t, locale } = useTranslation();
  const [hover, setHover] = useState<BarItem | null>(null);
  const hours = filled(stats.byHour) >= MIN_CHART_BUCKETS;
  const days = filled(stats.byWeekday) >= MIN_CHART_BUCKETS;
  if (!hours && !days) return null;
  const profile = dayProfile(stats.byHour);
  const parts: ShareItem[] = profile.map(({ part, share, ms }) => ({
    key: part,
    label: t(`ui.stats.part.${part}.name`),
    share,
    note: ms > 0 ? formatTime(ms, t) : "",
  }));
  const week: BarItem[] = weekdays(locale).map(([weekday, name]) => ({
    key: String(weekday),
    label: name,
    title: name,
    value: stats.byWeekday[weekday],
  }));
  const shownDay = hover ?? week[peakIndex(week.map((item) => item.value))];
  const lead = profile.reduce((best, item) => (item.share > best.share ? item : best));
  return (
    <div className={styles.when}>
      {hours ? (
        <Section id="hours" title={t(`ui.stats.part.${lead.part}.listener`)}>
          <div className={styles.dayPlan}>
            <Clock byHour={stats.byHour} />
            <ShareRows items={parts} />
          </div>
        </Section>
      ) : null}
      {days ? (
        <Section id="weekdays" title={t("ui.stats.by_weekday")} aside={<Readout value={formatTime(shownDay.value, t)} note={shownDay.title} />}>
          <BarChart items={week} label={t("ui.stats.by_weekday")} onHover={setHover} />
        </Section>
      ) : null}
    </div>
  );
}

function Top({ stats }: { stats: StatsOverview }): JSX.Element {
  const { t } = useTranslation();
  const [kind, setKind] = useState<TopKind>("tracks");
  const [all, setAll] = useState(false);
  const kinds = TOP_KINDS.filter((item) => stats.top[item].length > 0);
  const shownKind = kinds.includes(kind) ? kind : "tracks";
  const rows = stats.top[shownKind].slice(0, all ? undefined : TOP_SHOWN);
  const meta = (row: StatsRow) => t("ui.stats.plays", { count: row.plays });
  const time = (row: StatsRow) => formatTime(row.listenedMs, t);
  const named = rows.map((row) => (shownKind === "playlists" && row.id === "likes" ? { ...row, title: t("ui.library.liked") } : row));
  return (
    <Section id="top" title={t("ui.stats.top")}>
      <div className={`${styles.topTabs} ${look.sectionSwitch}`} role="tablist" aria-label={t("ui.stats.top")}>
        {kinds.map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={item === shownKind}
            className={look.tab}
            onClick={() => {
              setKind(item);
              setAll(false);
            }}
          >
            {item === shownKind ? <Lens group="stats-top" value={shownKind} radius={17} /> : null}
            {t(`ui.stats.top_${item}`)}
          </button>
        ))}
      </div>
      {shownKind === "tracks" ? <SongRows rows={named} meta={meta} time={time} ranked podium /> : null}
      {shownKind === "artists" ? <GroupRows rows={named} meta={meta} time={time} radius={24} open={(row) => artistHref(row.id)} /> : null}
      {shownKind === "albums" ? (
        <GroupRows rows={named} meta={meta} time={time} open={(row) => (row.openId ? `/collection?type=album&id=${encodeURIComponent(row.openId)}` : null)} />
      ) : null}
      {shownKind === "playlists" ? <GroupRows rows={named} meta={meta} time={time} open={(row) => playlistHref(row.id)} /> : null}
      {shownKind === "genres" ? <GroupRows rows={named} meta={meta} time={time} /> : null}
      {!all && stats.top[shownKind].length > TOP_SHOWN ? (
        <button type="button" className={`${look.pill} ${look.glass} ${styles.showAll}`} onClick={() => setAll(true)}>
          {t("ui.stats.show_all", { count: stats.top[shownKind].length })}
        </button>
      ) : null}
    </Section>
  );
}

function Habits({ stats }: { stats: StatsOverview }): JSX.Element {
  const { t, locale } = useTranslation();
  const { totals, previous, sessions } = stats;
  const total = (list: StatsShare[]) => list.reduce((sum, share) => sum + share.listenedMs, 0);
  const shares = (list: StatsShare[], prefix: string): ShareItem[] =>
    list.map((share) => ({
      key: share.kind,
      label: t(`ui.stats.${prefix}.${share.kind}`),
      share: share.listenedMs / Math.max(1, total(list)),
      note: formatTime(share.listenedMs, t),
    }));
  return (
    <Section id="habits" title={t("ui.stats.habits")}>
      <div className={styles.habits}>
        <Ring share={totals.completedRate} label={t("ui.stats.completed_rate")} note={<Delta now={totals.completedRate} before={previous?.completedRate} />} />
        <Ring share={totals.skipRate} label={t("ui.stats.skip_rate")} note={<Delta now={totals.skipRate} before={previous?.skipRate} />} />
        <Figure value={formatTime(sessions.averageMs, t)} label={t("ui.stats.average_session")} />
        <Figure
          value={formatTime(sessions.longestMs, t)}
          label={
            sessions.longestStartedAt
              ? t("ui.stats.longest_session", { date: formatInstant(sessions.longestStartedAt, locale) })
              : t("ui.stats.longest_session_plain")
          }
        />
      </div>
      {stats.sources.length > 1 || stats.origins.length > 1 ? (
        <div className={styles.sources}>
          {stats.sources.length > 1 ? (
            <div>
              <h3 className={styles.subTitle}>{t("ui.stats.started_from")}</h3>
              <ShareRows items={shares(stats.sources, "source")} />
            </div>
          ) : null}
          {stats.origins.length > 1 ? (
            <div>
              <h3 className={styles.subTitle}>{t("ui.stats.played_from")}</h3>
              <ShareRows items={shares(stats.origins, "origin")} />
            </div>
          ) : null}
        </div>
      ) : null}
    </Section>
  );
}

interface Story {
  id: string;
  title: string;
  rows: StatsRow[];
  meta: (row: StatsRow) => string;
}

/** The lists around the songs: cards beside each other on the wide screen, one card with a switch on the narrow one. */
function SongStories({ stats, range }: { stats: StatsOverview; range: RangeKey }): JSX.Element | null {
  const { t, locale } = useTranslation();
  const [chosen, setChosen] = useState("on-repeat");
  const plays = (row: StatsRow) => t("ui.stats.plays", { count: row.plays });
  const all: Story[] = [
    { id: "on-repeat", title: t("ui.stats.on_repeat"), rows: stats.onRepeat, meta: plays },
    {
      id: "discoveries",
      title: t("ui.stats.discoveries", { count: stats.newTracks }),
      rows: range === "all" ? [] : stats.discoveries,
      meta: (row) => (row.firstPlayedAt ? formatInstant(row.firstPlayedAt, locale) : ""),
    },
    { id: "replayed", title: t("ui.stats.most_replayed"), rows: stats.mostReplayed, meta: (row) => t("ui.stats.replays", { count: row.replays ?? 0 }) },
    { id: "skipped", title: t("ui.stats.most_skipped"), rows: stats.mostSkipped, meta: (row) => t("ui.stats.skips", { count: row.skips ?? 0 }) },
    {
      id: "forgotten",
      title: t("ui.stats.forgotten"),
      rows: stats.forgotten,
      meta: (row) => (row.lastPlayedAt ? new Date(row.lastPlayedAt).toLocaleDateString(locale, { month: "short", year: "numeric" }) : plays(row)),
    },
  ];
  const stories = all.filter((story) => story.rows.length > 0);
  if (stories.length === 0) return null;
  if (!phone)
    return (
      <div className={styles.lists}>
        {stories.map(({ id, title, rows, meta }) => (
          <Section key={id} id={id} title={title}>
            <SongRows rows={rows.slice(0, SIDE_SHOWN)} meta={meta} />
          </Section>
        ))}
      </div>
    );
  const shown = stories.find(({ id }) => id === chosen) ?? stories[0];
  return (
    <section className={styles.card} data-stats-section={shown.id}>
      <div className={`${styles.topTabs} ${look.sectionSwitch}`} role="tablist" aria-label={t("ui.stats.top_tracks")}>
        {stories.map(({ id, title }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={id === shown.id}
            className={look.tab}
            onClick={(event) => {
              setChosen(id);
              event.currentTarget.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
            }}
          >
            {id === shown.id ? <Lens group="stats-stories" value={shown.id} radius={17} /> : null}
            {title}
          </button>
        ))}
      </div>
      <SongRows key={shown.id} rows={shown.rows.slice(0, SIDE_SHOWN)} meta={shown.meta} />
    </section>
  );
}

function Growing({ stats }: { stats: StatsOverview }): JSX.Element {
  const { t } = useTranslation();
  const days = stats.calendar.filter((day) => day.plays > 0).length;
  return (
    <div className={styles.card} data-testid="stats-growing">
      <h2 className={styles.sectionTitle}>{t("ui.stats.growing")}</h2>
      <p className={styles.growingLine}>{t("ui.stats.growing_days", { count: days, total: MIN_CALENDAR_DAYS })}</p>
    </div>
  );
}

function Pages({ stats, range }: { stats: StatsOverview; range: RangeKey }): JSX.Element {
  const state = fullness(stats);
  const showCalendar = state === "full";
  return (
    <>
      <Enter index={1} screen="stats">
        <Lead stats={stats} range={range} />
        <Figures stats={stats} />
      </Enter>
      <Enter index={2} screen="stats">
        {showCalendar ? <Calendar days={stats.calendar} from={stats.range.from} to={stats.range.to} /> : null}
      </Enter>
      <Enter index={3} screen="stats">
        <div className={styles.pair}>
          <Top stats={stats} />
          <div className={styles.aside}>
            <When stats={stats} />
            <Habits stats={stats} />
          </div>
        </div>
      </Enter>
      <Enter index={4} screen="stats">
        {state === "first" ? <Growing stats={stats} /> : <SongStories stats={stats} range={range} />}
      </Enter>
    </>
  );
}

function CustomRange({
  value,
  today,
  onApply,
}: {
  value: { from: string; to: string };
  today: string;
  onApply: (next: { from: string; to: string }) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const [from, setFrom] = useState(value.from);
  const [to, setTo] = useState(value.to);
  const valid = from !== "" && to !== "" && from <= to;
  return (
    <form
      className={styles.customRange}
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) onApply({ from, to });
      }}
    >
      <label className={styles.dateField}>
        {t("ui.stats.from")}
        <input type="date" value={from} max={to || today} onChange={(event) => setFrom(event.target.value)} />
      </label>
      <label className={styles.dateField}>
        {t("ui.stats.to")}
        <input type="date" value={to} min={from} max={today} onChange={(event) => setTo(event.target.value)} />
      </label>
      <Button variant="primary" type="submit" disabled={!valid}>
        {t("ui.stats.show")}
      </Button>
    </form>
  );
}

function DeleteSheet({ target, stats, onClose }: { target: "range" | "all" | null; stats: StatsOverview | null; onClose: () => void }): JSX.Element {
  const { t, locale } = useTranslation();
  const [pending, setPending] = useState(false);
  const everywhere = useSync()?.account?.sharePlays === true;
  const days: StatsDays = target === "range" && stats?.range.from ? { from: stats.range.from, to: stats.range.to } : {};
  const confirm = async () => {
    if (pending) return;
    setPending(true);
    try {
      const events = await deleteStats(days);
      useToastStore.getState().show({ message: t("ui.stats.deleted", { count: events }), variant: "success" });
      onClose();
    } catch {
      useToastStore.getState().show({ message: t("ui.stats.delete_failed"), variant: "error" });
    } finally {
      setPending(false);
    }
  };
  const span = stats?.range.from ? `${formatDay(stats.range.from, locale, true)} – ${formatDay(stats.range.to, locale, true)}` : "";
  return (
    <Sheet
      open={target !== null}
      onClose={onClose}
      title={t(target === "all" ? "ui.stats.delete_all_title" : "ui.stats.delete_range_title")}
      actions={[
        { label: t("common.cancel"), onClick: onClose },
        { label: t("ui.stats.delete_confirm"), primary: true, onClick: () => void confirm(), disabled: pending },
      ]}
    >
      <p className={styles.sheetText}>{target === "all" ? t("ui.stats.delete_all_text") : t("ui.stats.delete_range_text", { span })}</p>
      {everywhere ? <p className={styles.sheetText}>{t("ui.stats.delete_everywhere")}</p> : null}
      <p className={styles.sheetText}>{t("ui.stats.delete_recs")}</p>
    </Sheet>
  );
}

/** Whose listening the page counts: this device's, or that of every device of the account. */
function AccountLine(): JSX.Element | null {
  const { t } = useTranslation();
  const account = useSync()?.account;
  const [asking, setAsking] = useState(false);
  if (!account) return null;
  const addPast = () =>
    void sharePlays(true, true).catch((error: unknown) => useToastStore.getState().show({ message: t(syncErrorKey(error)), variant: "error" }));
  return (
    <div className={`${styles.paused} ${styles.scope}`} data-testid="stats-account">
      <span>{t(account.sharePlays ? "ui.stats.account_line" : "ui.stats.device_line")}</span>
      {account.sharePlays && account.sharePast ? null : (
        <Button variant="text" onClick={account.sharePlays ? addPast : () => setAsking(true)}>
          {t(account.sharePlays ? "ui.stats.account_past" : "ui.stats.account_on")}
        </Button>
      )}
      <ShareSheet open={asking} onClose={() => setAsking(false)} />
    </div>
  );
}

export function Stats(): JSX.Element {
  const { t, locale } = useTranslation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [today] = useState(() => isoDate(new Date()));
  const range = parseRange(params.get("range"));
  const customFrom = params.get("from");
  const customTo = params.get("to");
  const custom = useMemo(() => (customFrom && customTo ? { from: customFrom, to: customTo } : null), [customFrom, customTo]);
  const days = useMemo(() => rangeDays(range, today, custom), [range, today, custom]);
  const { data, failed, reload } = useStatsOverview(days);
  const { paused, setPaused } = useStatsPaused();
  // what another device played has just arrived
  const changes = useSync()?.changes;
  const counted = useRef(changes);
  useEffect(() => {
    if (counted.current !== undefined && counted.current !== changes) reload();
    counted.current = changes;
  }, [changes, reload]);
  const [moreAnchor, setMoreAnchor] = useState<HTMLElement | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [customAnchor, setCustomAnchor] = useState<HTMLElement | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [deleting, setDeleting] = useState<"range" | "all" | null>(null);
  usePageBackdrop(data?.top.tracks[0]?.coverUrl);

  const pick = (key: RangeKey, anchor: HTMLElement) => {
    if (key === "custom") {
      setCustomAnchor(anchor);
      setCustomOpen(true);
      return;
    }
    setParams({ range: key }, { replace: true });
  };

  const save = (format: "json" | "csv") => {
    void exportStats(format, days).then((error) => {
      if (error) useToastStore.getState().show({ message: error, variant: "error" });
    });
  };

  const state = data ? fullness(data) : null;
  const items: MenuItem[] = [
    { label: t("ui.stats.export_json"), disabled: state === "never", onSelect: () => save("json") },
    { label: t("ui.stats.export_csv"), disabled: state === "never", onSelect: () => save("csv") },
    "separator",
    ...(range !== "all"
      ? [{ label: t("ui.stats.delete_range"), disabled: !data || data.totals.listenedMs === 0, onSelect: () => setDeleting("range") } as MenuItem]
      : []),
    { label: t("ui.stats.delete_all"), danger: true, disabled: state === "never", onSelect: () => setDeleting("all") },
  ];
  const customLabel = custom ? `${formatDay(custom.from, locale)} – ${formatDay(custom.to, locale)}` : t("ui.stats.range_custom");

  let content: JSX.Element | null = null;
  if (failed && !data) {
    content = (
      <EmptyState
        title={t("ui.stats.failed_title")}
        message={t("ui.stats.failed_message")}
        actions={[{ label: t("ui.library.retry"), primary: true, onClick: reload }]}
      />
    );
  } else if (state === "never") {
    content = (
      <div data-testid="stats-empty">
        <EmptyState
          title={t("ui.stats.empty_title")}
          message={t("ui.stats.empty_message")}
          actions={[{ label: t("ui.stats.empty_action"), primary: true, onClick: () => navigateWithTransition(navigate, "/library") }]}
        />
      </div>
    );
  } else if (state === "silent") {
    content = (
      <div data-testid="stats-silent">
        <EmptyState
          title={t("ui.stats.silent_title")}
          message={t("ui.stats.silent_message")}
          actions={[{ label: t("ui.stats.silent_action"), primary: true, onClick: () => setParams({ range: "all" }, { replace: true }) }]}
        />
      </div>
    );
  } else if (data) {
    content = <Pages stats={data} range={range} />;
  }

  return (
    <div className={styles.page} data-testid="stats-page">
      <Enter index={0} screen="stats">
        <div className={styles.statsHeader}>
          <h1 className={styles.title}>{t("ui.stats.title")}</h1>
          <div className={styles.bar} hidden={state === "never"}>
            <div className={`${styles.ranges} ${look.sectionSwitch}`} role="tablist" aria-label={t("ui.stats.range")}>
              {RANGE_KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={key === range}
                  aria-label={key === "custom" ? customLabel : undefined}
                  aria-expanded={key === "custom" ? customOpen : undefined}
                  className={look.pill}
                  onClick={(event) => pick(key, event.currentTarget)}
                >
                  {key === range ? <Lens group="stats-range" value={range} radius={17} /> : null}
                  {key === "custom" ? (phone ? (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                      <rect x="3" y="5" width="18" height="16" rx="4" />
                      <path d="M7.5 3v4m9-4v4M3 10h18M8 15h3" />
                    </svg>
                  ) : customLabel) : t(`ui.stats.range_${key}`)}
                </button>
              ))}
            </div>
            <div className={styles.barEnd}>
              <button type="button" aria-label={t("ui.history.title")} className={`${look.pill} ${look.glass}`} onClick={() => navigateWithTransition(navigate, "/stats/history")}>
                <Icon name="history" size={phone ? 20 : 16} />
                {!phone && t("ui.history.title")}
              </button>
              <button
                type="button"
                className={`${look.pill} ${look.glass} ${look.square}`}
                aria-label={t("ui.stats.more_actions")}
                aria-haspopup="menu"
                aria-expanded={moreOpen}
                onClick={(event) => {
                  setMoreAnchor(event.currentTarget);
                  setMoreOpen(true);
                }}
              >
                <Icon name="more" size={phone ? 20 : 16} />
              </button>
            </div>
          </div>
        </div>
        {paused ? (
          <div className={styles.paused} data-testid="stats-paused">
            <span>{t("ui.stats.paused_line")}</span>
            <Button variant="text" onClick={() => setPaused(false)}>
              {t("ui.stats.resume")}
            </Button>
          </div>
        ) : null}
        <AccountLine />
      </Enter>
      {content}
      {data && state !== "never" ? <p className={styles.private}>{t("ui.stats.private")}</p> : null}
      <Menu open={moreOpen} anchor={moreAnchor} onClose={() => setMoreOpen(false)} items={items} />
      <Popover open={customOpen} anchor={customAnchor} onClose={() => setCustomOpen(false)} title={t("ui.stats.range_custom")} width={300}>
        <CustomRange
          value={custom ?? { from: addDays(today, -29), to: today }}
          today={today}
          onApply={(next) => {
            setParams({ range: "custom", from: next.from, to: next.to }, { replace: true });
            setCustomOpen(false);
          }}
        />
      </Popover>
      <DeleteSheet target={deleting} stats={data} onClose={() => setDeleting(null)} />
    </div>
  );
}
