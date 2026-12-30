import { useCallback, useEffect, useId, useState, type CSSProperties, type JSX, type ReactNode } from "react";
import { Button } from "../components/Button";
import { IconButton } from "../components/IconButton";
import { ModalPanel } from "../components/ModalPanel";
import { Sheet } from "../components/Sheet";
import { Tabs } from "../components/Tabs";
import { TextField } from "../components/TextField";
import { useToastStore } from "../feedback/toastStore";
import { Icon } from "../icons/Icon";
import { useTranslation } from "../ports/i18n";
import { PlanBadge } from "../plans/PlanBadge";
import type { Tier } from "../beta/betaStore";
import {
  banUser,
  deleteUser,
  grantPlan,
  readAdminDetails,
  readAdminOverview,
  syncErrorKey,
  type SyncAdminDetails,
  type SyncAdminOverview,
} from "../ports/sync";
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

type User = SyncAdminOverview["users"][number];

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** Someone seen this recently counts as being here now. */
const HERE_MS = 10 * MINUTE;

const lastSeen = (user: User): number => Math.max(user.lastPlayAt ?? 0, user.lastSeenAt ?? 0);
const isHere = (user: User): boolean => Date.now() - lastSeen(user) < HERE_MS;
const planOf = (user: User): Tier | null => (user.plan?.tier === "plus" || user.plan?.tier === "pro" ? user.plan.tier : null);

const SHOWN = {
  all: { label: "ui.admin.show_all", takes: () => true },
  here: { label: "ui.admin.show_here", takes: isHere },
  plan: { label: "ui.admin.show_plan", takes: (user: User) => planOf(user) !== null },
  closed: { label: "ui.admin.show_banned", takes: (user: User) => Boolean(user.bannedAt) },
} as const;
type Shown = keyof typeof SHOWN;

/** The people on the left, whoever is chosen on the right; a narrow window has room for one of the two. */
function Content({ titleId, onClose }: { titleId: string; onClose(): void }): JSX.Element {
  const { t } = useTranslation();
  const [id, setId] = useState<number | null>(null);
  const [overview, setOverview] = useState<SyncAdminOverview | null>(null);
  const [details, setDetails] = useState<SyncAdminDetails | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let wanted = true;
    setErrorKey(null);
    readAdminOverview()
      .then((next) => wanted && setOverview(next))
      .catch((error: unknown) => wanted && setErrorKey(syncErrorKey(error)));
    return () => {
      wanted = false;
    };
  }, [round]);

  useEffect(() => {
    if (id === null) return;
    let wanted = true;
    readAdminDetails(id)
      .then((next) => wanted && setDetails(next))
      .catch((error: unknown) => wanted && setErrorKey(syncErrorKey(error)));
    return () => {
      wanted = false;
    };
  }, [id, round]);

  const again = () => setRound((now) => now + 1);
  const choose = (next: number | null) => {
    if (next === id) return;
    setErrorKey(null);
    setDetails(null);
    setId(next);
  };

  return (
    <>
      <header className={styles.head} data-sheet-grip="">
        {id !== null ? <IconButton icon="back" label={t("ui.admin.back")} onClick={() => choose(null)} /> : null}
        <h2 id={titleId} className={styles.title}>
          {t("ui.admin.title")}
        </h2>
        <IconButton icon="refresh" label={t("ui.admin.refresh")} onClick={again} />
        <IconButton icon="close" label={t("common.close")} onClick={onClose} />
      </header>
      <div className={styles.split} data-chosen={id !== null ? "" : undefined}>
        {overview ? <People users={overview.users} chosen={id} onOpen={choose} /> : null}
        <div className={styles.main} key={id ?? "all"}>
          {errorKey ? (
            <p className={styles.error} role="alert">
              {t(errorKey)}
            </p>
          ) : null}
          {(id === null ? overview : details) || errorKey ? null : <p className={styles.empty}>{t("ui.admin.loading")}</p>}
          {id === null && overview ? <Summary overview={overview} onOpen={choose} /> : null}
          {id !== null && details ? (
            <Person
              details={details}
              onChanged={again}
              onDeleted={() => {
                choose(null);
                again();
              }}
            />
          ) : null}
        </div>
      </div>
    </>
  );
}

function Letter({ user, size = 38 }: { user: User; size?: number }): JSX.Element {
  return (
    <span className={styles.letter} style={{ "--letter": `${size}px` } as CSSProperties} data-here={isHere(user) ? "" : undefined} aria-hidden="true">
      {[...user.name][0]?.toUpperCase()}
    </span>
  );
}

function People({ users, chosen, onOpen }: { users: User[]; chosen: number | null; onOpen(id: number): void }): JSX.Element {
  const { t } = useTranslation();
  const ago = useAgo();
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState<Shown>("all");
  const wanted = query.trim().toLowerCase();
  const list = users.filter((user) => SHOWN[shown].takes(user) && user.name.toLowerCase().includes(wanted)).sort((a, b) => lastSeen(b) - lastSeen(a));
  return (
    <section className={styles.people} aria-label={t("ui.admin.users")}>
      <div className={styles.find}>
        <TextField label={t("ui.admin.search")} placeholder={t("ui.admin.search")} value={query} onChange={setQuery} onClear={() => setQuery("")} />
        <div className={styles.chips} role="group" aria-label={t("ui.admin.users")}>
          {(Object.keys(SHOWN) as Shown[]).map((key) => (
            <button key={key} type="button" aria-pressed={shown === key} onClick={() => setShown(key)}>
              {t(SHOWN[key].label)}
              <i>{users.filter(SHOWN[key].takes).length}</i>
            </button>
          ))}
        </div>
      </div>
      {list.length === 0 ? <p className={styles.empty}>{t("ui.admin.nobody")}</p> : null}
      <ul className={styles.list}>
        {list.map((user) => {
          const plan = planOf(user);
          return (
            <li key={user.id}>
              <button type="button" className={styles.user} aria-pressed={chosen === user.id} onClick={() => onOpen(user.id)}>
                <Letter user={user} />
                <span className={styles.text}>
                  <b>{user.name}</b>
                  <span>{user.bannedAt ? <em className={styles.banned}>{t("ui.admin.banned")}</em> : ago(lastSeen(user))}</span>
                </span>
                {plan ? <PlanBadge tier={plan} /> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const MOST = 8;

function Summary({ overview, onOpen }: { overview: SyncAdminOverview; onOpen(id: number): void }): JSX.Element {
  const { t } = useTranslation();
  const { users } = overview;
  const most = [...users]
    .filter((user) => user.listenedMs > 0)
    .sort((a, b) => b.listenedMs - a.listenedMs)
    .slice(0, MOST);
  return (
    <>
      <Figures
        items={[
          [t("ui.admin.users"), overview.totalUsers.toLocaleString()],
          [t("ui.admin.here"), users.filter(isHere).length.toLocaleString()],
          [t("ui.admin.fresh"), users.filter((user) => Date.now() - user.createdAt < 7 * DAY).length.toLocaleString()],
          [t("ui.admin.listened"), formatTime(overview.totalListenedMs, t)],
          [t("ui.admin.plays"), overview.totalPlays.toLocaleString()],
          [t("ui.admin.records"), overview.totalRecords.toLocaleString()],
        ]}
      />
      {most.length > 0 ? (
        <section className={`${styles.pane} ${styles.most}`}>
          <h3>{t("ui.admin.most")}</h3>
          <ol>
            {most.map((user) => (
              <li key={user.id}>
                <button type="button" onClick={() => onOpen(user.id)}>
                  <b>{user.name}</b>
                  <span className={styles.bar} aria-hidden="true">
                    <i style={{ width: `${(user.listenedMs / most[0].listenedMs) * 100}%` }} />
                  </span>
                  <span>{formatTime(user.listenedMs, t)}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </>
  );
}

function Person({ details, onChanged, onDeleted }: { details: SyncAdminDetails; onChanged(): void; onDeleted(): void }): JSX.Element {
  const { t } = useTranslation();
  const when = useWhen();
  const ago = useAgo();
  const { user } = details;
  const plan = planOf(user);
  return (
    <>
      <div className={styles.hero}>
        <Letter user={user} size={60} />
        <div>
          <h3>
            {user.name}
            {plan ? <PlanBadge tier={plan} /> : null}
          </h3>
          <p>
            {t("ui.admin.seen", { when: ago(lastSeen(user)) })} · {t("ui.admin.registered", { when: when(user.createdAt) })}
          </p>
          {user.bannedAt ? <em className={styles.banned}>{t("ui.admin.banned_at", { when: when(user.bannedAt) })}</em> : null}
        </div>
      </div>
      <Figures
        items={[
          [t("ui.admin.listened"), formatTime(user.listenedMs, t)],
          [t("ui.admin.week"), formatTime(details.weekListenedMs, t)],
          [t("ui.admin.plays"), user.plays.toLocaleString()],
          [t("ui.admin.likes"), user.likes.toLocaleString()],
        ]}
      />
      <div className={styles.pane}>
        <Plan key={user.id} user={user} onChanged={onChanged} />
        {user.admin === false ? <Actions user={user} onChanged={onChanged} onDeleted={onDeleted} /> : null}
      </div>
      <Details details={details} />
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
          {
            label: t(shown === "ban" ? "ui.admin.ban" : "ui.admin.delete"),
            primary: true,
            disabled: busy,
            onClick: () => void (shown === "ban" ? ban(true) : erase()),
          },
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
        <span>{held ? (held.until ? t("ui.plans.until", { when: when(held.until) }) : t("ui.plans.forever")) : t("ui.admin.plan_none")}</span>
      </header>
      <div className={styles.tier}>
        <Tabs
          label={t("ui.admin.plan")}
          value={tier}
          onChange={setTier}
          items={[
            { id: "plus", label: t("ui.plans.plus.name") },
            { id: "pro", label: t("ui.plans.pro.name") },
          ]}
        />
        {held ? (
          <Button size="s" className={styles.erase} disabled={busy} onClick={() => void give(null, null)}>
            {t("ui.admin.plan_take")}
          </Button>
        ) : null}
      </div>
      <div className={styles.terms}>
        {TERMS.map((days) => (
          <Button key={days ?? "ever"} disabled={busy} onClick={() => void give(tier, days)}>
            {t(`ui.admin.plan_${days ?? "ever"}`)}
          </Button>
        ))}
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

/** How long ago, in words, while it was not long; the date after that. */
function useAgo(): (at: number) => string {
  const { t, locale } = useTranslation();
  return useCallback(
    (at) => {
      if (!at) return t("ui.admin.never");
      const past = Date.now() - at;
      if (past < MINUTE) return t("ui.admin.now");
      const words = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "short" });
      if (past < 60 * MINUTE) return words.format(-Math.floor(past / MINUTE), "minute");
      if (past < DAY) return words.format(-Math.floor(past / (60 * MINUTE)), "hour");
      if (past < 30 * DAY) return words.format(-Math.floor(past / DAY), "day");
      return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(at);
    },
    [locale, t],
  );
}

function Figures({ items }: { items: [label: string, value: string][] }): JSX.Element {
  return (
    <dl className={styles.figures} style={{ "--across": items.length === 4 ? 4 : 3 } as CSSProperties}>
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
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
      <Lines
        empty={none}
        lines={details.recent.map((play) => ({ title: play.title, under: play.artist, end: when(play.startedAt), more: clock(play.playedMs) }))}
      />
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
      <Lines
        empty={t("ui.admin.nothing")}
        lines={details.playlists.map((list) => ({ title: list.title, under: "", end: t("ui.admin.songs", { n: list.songs }) }))}
      />
    ),
  };
  return (
    <>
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
