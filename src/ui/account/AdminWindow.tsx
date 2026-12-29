import { useCallback, useEffect, useId, useState, type JSX, type ReactNode } from "react";
import { Button } from "../components/Button";
import { IconButton } from "../components/IconButton";
import { ModalPanel } from "../components/ModalPanel";
import { Sheet } from "../components/Sheet";
import { Tabs } from "../components/Tabs";
import { useToastStore } from "../feedback/toastStore";
import { Icon } from "../icons/Icon";
import { useTranslation } from "../ports/i18n";
import { PlanBadge } from "../plans/PlanBadge";
import type { Tier } from "../beta/betaStore";
import { banUser, deleteUser, grantPlan, readAdminDetails, readAdminOverview, syncErrorKey, type SyncAdminDetails, type SyncAdminOverview } from "../ports/sync";
import { formatTime } from "../screens/stats/statsModel";
import styles from "./AdminWindow.module.css";

const clock = (ms: number): string => {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

type View = "recent" | "top" | "added" | "playlists";

export function AdminWindow({ open, onClose }: { open: boolean; onClose(): void }): JSX.Element | null {
  const titleId = useId();
  return (
    <ModalPanel open={open} onClose={onClose} labelledBy={titleId} classes={styles}>
      <Content titleId={titleId} onClose={onClose} />
    </ModalPanel>
  );
}

function Content({ titleId, onClose }: { titleId: string; onClose(): void }): JSX.Element {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<{ id: number; name: string } | null>(null);
  const [overview, setOverview] = useState<SyncAdminOverview | null>(null);
  const [details, setDetails] = useState<SyncAdminDetails | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const id = chosen?.id;

  useEffect(() => {
    let wanted = true;
    setErrorKey(null);
    const read = id === undefined ? readAdminOverview().then((next) => wanted && setOverview(next)) : readAdminDetails(id).then((next) => wanted && setDetails(next));
    read.catch((error: unknown) => wanted && setErrorKey(syncErrorKey(error)));
    return () => {
      wanted = false;
    };
  }, [id, round]);

  const ready = id === undefined ? overview : details;
  return (
    <>
      <header className={styles.head} data-sheet-grip="">
        {chosen ? (
          <IconButton
            icon="back"
            label={t("ui.admin.back")}
            onClick={() => {
              setChosen(null);
              setDetails(null);
            }}
          />
        ) : null}
        <h2 id={titleId} className={styles.title}>
          {chosen?.name ?? t("ui.admin.title")}
        </h2>
        <IconButton icon="refresh" label={t("ui.admin.refresh")} onClick={() => setRound(round + 1)} />
        <IconButton icon="close" label={t("common.close")} onClick={onClose} />
      </header>
      <div className={styles.body}>
        {errorKey ? (
          <p className={styles.error} role="alert">
            {t(errorKey)}
          </p>
        ) : null}
        {!ready && !errorKey ? <p className={styles.empty}>{t("ui.admin.loading")}</p> : null}
        {id === undefined && overview ? <Overview overview={overview} onOpen={setChosen} /> : null}
        {id !== undefined && details ? (
          <>
            {details.user.admin === false ? (
              <Actions
                user={details.user}
                onChanged={() => setRound(round + 1)}
                onDeleted={() => {
                  setChosen(null);
                  setDetails(null);
                }}
              />
            ) : null}
            <Plan user={details.user} onChanged={() => setRound((now) => now + 1)} />
            <Details details={details} />
          </>
        ) : null}
      </div>
    </>
  );
}

/** Closing the account can be taken back, deleting cannot: both ask first. */
function Actions({ user, onChanged, onDeleted }: { user: SyncAdminDetails["user"]; onChanged(): void; onDeleted(): void }): JSX.Element {
  const { t } = useTranslation();
  const [asked, setAsked] = useState<"ban" | "delete" | null>(null);
  // the words stay while the question closes
  const [shown, setShown] = useState<"ban" | "delete">("ban");
  const [busy, setBusy] = useState(false);
  const { name } = user;
  const ask = (what: "ban" | "delete") => {
    setShown(what);
    setAsked(what);
  };
  const run = async (work: () => Promise<void>, message: string, done: () => void) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
      useToastStore.getState().show({ message, variant: "checkmark" });
      setAsked(null);
      done();
    } catch (error) {
      useToastStore.getState().show({ message: t(syncErrorKey(error)), variant: "error" });
    }
    setBusy(false);
  };
  const ban = (banned: boolean) => run(() => banUser(user.id, banned), t(banned ? "ui.admin.ban_done" : "ui.admin.unban_done", { name }), onChanged);
  const erase = () => run(() => deleteUser(user.id), t("ui.admin.delete_done", { name }), onDeleted);
  return (
    <div className={styles.actions}>
      {user.bannedAt ? (
        <Button disabled={busy} onClick={() => void ban(false)}>
          <Icon name="undo" size={16} />
          {t("ui.admin.unban")}
        </Button>
      ) : (
        <Button disabled={busy} onClick={() => ask("ban")}>
          <Icon name="ban" size={16} />
          {t("ui.admin.ban")}
        </Button>
      )}
      <Button className={styles.erase} disabled={busy} onClick={() => ask("delete")}>
        <Icon name="trash" size={16} />
        {t("ui.admin.delete")}
      </Button>
      <Sheet
        open={asked !== null}
        onClose={() => setAsked(null)}
        title={t(shown === "ban" ? "ui.admin.ban_title" : "ui.admin.delete_title", { name })}
        actions={[
          { label: t("common.cancel"), onClick: () => setAsked(null) },
          { label: t(shown === "ban" ? "ui.admin.ban" : "ui.admin.delete"), primary: true, disabled: busy, onClick: () => void (shown === "ban" ? ban(true) : erase()) },
        ]}
      >
        {t(shown === "ban" ? "ui.admin.ban_text" : "ui.admin.delete_text")}
      </Sheet>
    </div>
  );
}

const TERMS = [30, 90, 365, null] as const;

/** Gives a plan, adds time to it or takes it away. Any of it can be changed back, so nothing is asked. */
function Plan({ user, onChanged }: { user: SyncAdminDetails["user"]; onChanged(): void }): JSX.Element {
  const { t } = useTranslation();
  const when = useWhen();
  const held = user.plan ?? null;
  const [tier, setTier] = useState<Tier>(held?.tier === "pro" ? "pro" : "plus");
  const [busy, setBusy] = useState(false);
  const give = async (wanted: Tier | null, days: number | null) => {
    if (busy) return;
    setBusy(true);
    try {
      await grantPlan(user.id, wanted, days);
      const key = wanted ? "ui.admin.plan_given" : "ui.admin.plan_taken";
      useToastStore.getState().show({ message: t(key, { name: user.name, plan: wanted ? t(`ui.plans.${wanted}.name`) : "" }), variant: "checkmark" });
      onChanged();
    } catch (error) {
      useToastStore.getState().show({ message: t(syncErrorKey(error)), variant: "error" });
    }
    setBusy(false);
  };
  return (
    <section className={styles.plan} aria-label={t("ui.admin.plan")}>
      <header>
        <b>{t("ui.admin.plan")}</b>
        {held && (held.tier === "plus" || held.tier === "pro") ? <PlanBadge tier={held.tier} /> : null}
        <span>{held ? (held.until ? t("ui.plans.until", { when: when(held.until) }) : t("ui.plans.forever")) : t("ui.admin.plan_none")}</span>
      </header>
      <Tabs
        label={t("ui.admin.plan")}
        value={tier}
        onChange={setTier}
        items={[
          { id: "plus", label: t("ui.plans.plus.name") },
          { id: "pro", label: t("ui.plans.pro.name") },
        ]}
      />
      <div className={styles.terms}>
        {TERMS.map((days) => (
          <Button key={days ?? "ever"} disabled={busy} onClick={() => void give(tier, days)}>
            {t(`ui.admin.plan_${days ?? "ever"}`)}
          </Button>
        ))}
        {held ? (
          <Button className={styles.erase} disabled={busy} onClick={() => void give(null, null)}>
            {t("ui.admin.plan_take")}
          </Button>
        ) : null}
      </div>
    </section>
  );
}

function useWhen(): (at: number | null) => string {
  const { t, locale } = useTranslation();
  return useCallback(
    (at) => (at ? new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(at) : t("ui.admin.never")),
    [locale, t],
  );
}

function Figures({ items }: { items: [label: string, value: string][] }): JSX.Element {
  return (
    <dl className={styles.figures}>
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Overview({ overview, onOpen }: { overview: SyncAdminOverview; onOpen(user: { id: number; name: string }): void }): JSX.Element {
  const { t } = useTranslation();
  const when = useWhen();
  const seen = (user: SyncAdminOverview["users"][number]) => Math.max(user.lastPlayAt ?? 0, user.lastSeenAt ?? 0);
  const users = [...overview.users].sort((a, b) => seen(b) - seen(a));
  return (
    <>
      <Figures
        items={[
          [t("ui.admin.users"), overview.totalUsers.toLocaleString()],
          [t("ui.admin.plays"), overview.totalPlays.toLocaleString()],
          [t("ui.admin.listened"), formatTime(overview.totalListenedMs, t)],
          [t("ui.admin.records"), overview.totalRecords.toLocaleString()],
        ]}
      />
      <ul className={styles.list}>
        {users.map((user) => (
          <li key={user.id}>
            <button type="button" className={styles.user} onClick={() => onOpen(user)}>
              <span className={styles.text}>
                <b>
                  {user.name}
                  {user.bannedAt ? <em className={styles.banned}>{t("ui.admin.banned")}</em> : null}
                  {user.plan?.tier === "plus" || user.plan?.tier === "pro" ? <PlanBadge tier={user.plan.tier} /> : null}
                </b>
                <span>{t("ui.admin.user_line", { plays: user.plays, time: formatTime(user.listenedMs, t), likes: user.likes, playlists: user.playlists })}</span>
                <span>{t("ui.admin.seen", { when: when(user.lastSeenAt) })}</span>
              </span>
              <Icon name="forward" size={16} />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

interface Line {
  title: string;
  under: string;
  end: string;
  more?: string;
}

function Lines({ lines, empty, numbered }: { lines: Line[]; empty: string; numbered?: boolean }): JSX.Element {
  if (lines.length === 0) return <p className={styles.empty}>{empty}</p>;
  return (
    <ol className={styles.list}>
      {lines.map((line, index) => (
        <li key={index} className={styles.line}>
          {numbered ? <span className={styles.rank}>{index + 1}</span> : null}
          <span className={styles.text}>
            <b>{line.title}</b>
            {line.under ? <span>{line.under}</span> : null}
          </span>
          <span className={styles.end}>
            <span>{line.end}</span>
            {line.more ? <span>{line.more}</span> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Details({ details }: { details: SyncAdminDetails }): JSX.Element {
  const { t } = useTranslation();
  const when = useWhen();
  const [view, setView] = useState<View>("recent");
  const { user } = details;
  const none = t("ui.admin.no_plays");
  const top = (items: SyncAdminDetails["topTracks"]): Line[] =>
    items.map((item) => ({ title: item.title, under: item.artist, end: t("ui.admin.times", { n: item.plays }), more: formatTime(item.listenedMs, t) }));
  const views: Record<View, () => ReactNode> = {
    recent: () => (
      <Lines empty={none} lines={details.recent.map((play) => ({ title: play.title, under: play.artist, end: when(play.startedAt), more: clock(play.playedMs) }))} />
    ),
    top: () => (
      <>
        <h3 className={styles.section}>{t("ui.admin.top_tracks")}</h3>
        <Lines numbered empty={none} lines={top(details.topTracks)} />
        <h3 className={styles.section}>{t("ui.admin.top_artists")}</h3>
        <Lines numbered empty={none} lines={top(details.topArtists)} />
      </>
    ),
    added: () => (
      <Lines
        empty={t("ui.admin.nothing")}
        lines={details.added.map((song) => ({ title: song.title, under: song.artist, end: when(song.at), more: song.playlist ?? t("ui.admin.liked") }))}
      />
    ),
    playlists: () => (
      <Lines empty={t("ui.admin.nothing")} lines={details.playlists.map((list) => ({ title: list.title, under: "", end: t("ui.admin.songs", { n: list.songs }) }))} />
    ),
  };
  return (
    <>
      <Figures
        items={[
          [t("ui.admin.plays"), user.plays.toLocaleString()],
          [t("ui.admin.listened"), formatTime(user.listenedMs, t)],
          [t("ui.admin.week"), formatTime(details.weekListenedMs, t)],
          [t("ui.admin.likes"), user.likes.toLocaleString()],
        ]}
      />
      <p className={styles.dates}>
        {t("ui.admin.registered", { when: when(user.createdAt) })} · {t("ui.admin.seen", { when: when(user.lastSeenAt) })}
        {user.bannedAt ? <em className={styles.banned}>{t("ui.admin.banned_at", { when: when(user.bannedAt) })}</em> : null}
      </p>
      <div className={styles.tabs}>
        <Tabs
          label={user.name}
          value={view}
          onChange={setView}
          items={[
            { id: "recent", label: t("ui.admin.tab_recent") },
            { id: "top", label: t("ui.admin.tab_top") },
            { id: "added", label: t("ui.admin.tab_added") },
            { id: "playlists", label: t("ui.admin.tab_playlists") },
          ]}
        />
      </div>
      {views[view]()}
    </>
  );
}
