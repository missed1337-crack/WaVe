import { useEffect, useEffectEvent, useRef, useState, type CSSProperties, type JSX, type ReactNode } from "react";
import { playlistHref } from "../../app/hrefs";
import { Button } from "../../components/Button";
import { Cover } from "../../components/Cover";
import { TextField } from "../../components/TextField";
import { useScrollActivity } from "../../components/useScrollActivity";
import { Icon } from "../../icons/Icon";
import { useTranslation } from "../../ports/i18n";
import {
  ACCOUNT_SERVICES,
  ImportError,
  errorMessage,
  moveLists,
  type AccountLibrary,
  type AccountList,
  type AccountService,
  type ImportActions,
  type ImportSummary,
  type ImportTarget,
  type MoveProgress,
  type MoveResult,
  type TransferPorts,
} from "../../ports/imports";
import glass from "../../sheets/GlassSheet.module.css";
import { ServiceMark } from "../../tour/ServiceMark";
import sheet from "./ImportSheet.module.css";
import { TargetSegments, type TargetKind } from "./TargetChoice";
import styles from "./TransferPane.module.css";

type Phase =
  | { kind: "choose" }
  | { kind: "signing"; service: AccountService }
  | { kind: "listing" }
  | { kind: "pick"; library: AccountLibrary; signedIn: boolean }
  | { kind: "moving"; service: AccountService; progress: MoveProgress | null }
  | { kind: "done"; service: AccountService; result: MoveResult }
  | { kind: "error"; error: unknown; service: AccountService | null };

export interface TransferPaneProps {
  ports: TransferPorts;
  post: ImportActions["post"];
  /** A target the sheet was opened for: everything goes there. */
  target?: ImportTarget;
  title: ReactNode;
  /** The sheet's tabs, shown while nothing is under way. */
  tabs: ReactNode;
  headingId: string;
  note?: string | null;
  onClose(): void;
  onStarted?(summaries: ImportSummary[]): void;
  onOpenReport(importId: string): void;
}

const LIKES_TARGETS: readonly TargetKind[] = ["liked", "new"];

export function TransferPane({ ports, post, target, title, tabs, headingId, note, onClose, onStarted, onOpenReport }: TransferPaneProps): JSX.Element {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<Phase>({ kind: "choose" });
  const [profile, setProfile] = useState("");
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [likesTo, setLikesTo] = useState<TargetKind>("liked");
  const work = useRef<AbortController | null>(null);
  const page = useRef<AccountService | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  useScrollActivity(listRef);

  const stop = () => {
    work.current?.abort(new DOMException("cancelled", "AbortError"));
    work.current = null;
    if (page.current) ports.release(page.current);
    page.current = null;
  };
  const abandon = useEffectEvent(stop);
  useEffect(() => () => abandon(), []);

  const begin = () => {
    stop();
    const controller = new AbortController();
    work.current = controller;
    return { signal: controller.signal, live: () => work.current === controller };
  };

  const back = () => {
    stop();
    setPhase({ kind: "choose" });
  };

  const offer = (library: AccountLibrary, signedIn: boolean) => {
    setChosen(new Set(library.lists.map((list) => list.id)));
    setPhase({ kind: "pick", library, signedIn });
  };

  const signIn = async (service: AccountService) => {
    if (!ports.signIn) return;
    const { signal, live } = begin();
    page.current = service;
    setPhase({ kind: "signing", service });
    try {
      const library = await ports.signIn(service, signal, () => live() && setPhase({ kind: "listing" }));
      if (!live()) return;
      if (library) offer(library, true);
      else back();
    } catch (error) {
      if (live()) setPhase({ kind: "error", error, service });
    }
  };

  const readProfile = async () => {
    if (!profile.trim()) return;
    const { signal, live } = begin();
    setPhase({ kind: "listing" });
    try {
      const library = await ports.profile(profile, signal);
      if (live()) offer(library, false);
    } catch (error) {
      if (live()) setPhase({ kind: "error", error, service: null });
    }
  };

  const signOut = async (service: AccountService) => {
    back();
    await ports.signOut(service).catch(() => {});
  };

  const move = async (service: AccountService, lists: readonly AccountList[]) => {
    // the signed-in page stays open: it does the reading
    const controller = new AbortController();
    work.current = controller;
    const live = () => work.current === controller;
    setPhase({ kind: "moving", service, progress: null });
    const targetOf = (list: AccountList): ImportTarget | undefined => target ?? (list.kind === "likes" && likesTo === "liked" ? { kind: "liked" } : undefined);
    const result = await moveLists(lists, targetOf, post, controller.signal, (progress) => live() && setPhase({ kind: "moving", service, progress }));
    if (!live()) return;
    stop();
    setPhase({ kind: "done", service, result });
    if (result.summaries.length) onStarted?.(result.summaries);
  };

  const close = () => {
    stop();
    onClose();
  };

  const nameOf = (list: AccountList, service: AccountService) =>
    list.kind === "likes" ? t(`ui.imports.account.likes_${service}`) : list.title || t("ui.imports.account.untitled");
  const why = (error: unknown) => {
    const message = errorMessage(error);
    return t(message.key, message.vars);
  };

  switch (phase.kind) {
    case "choose":
      return (
        <>
          {title}
          {tabs}
          {ports.signIn ? (
            <>
              <ul className={styles.services}>
                {ACCOUNT_SERVICES.map((service) => (
                  <li key={service}>
                    <button type="button" className={styles.service} data-service={service} onClick={() => void signIn(service)}>
                      <ServiceMark source={service} size={24} />
                      <span className={styles.text}>
                        <b>{t(`ui.imports.account.sign_in_${service}`)}</b>
                        <span>{t(`ui.imports.account.line_${service}`)}</span>
                      </span>
                      <Icon name="forward" size={16} />
                    </button>
                  </li>
                ))}
              </ul>
              <p className={glass.caption}>{t("ui.imports.account.privacy")}</p>
            </>
          ) : null}
          <TextField
            value={profile}
            onChange={setProfile}
            label={t("ui.imports.account.profile_label")}
            placeholder={t("ui.imports.account.profile_placeholder")}
            onClear={() => setProfile("")}
            onSubmit={() => void readProfile()}
          />
          <div className={glass.footer}>
            <Button onClick={close}>{t("ui.imports.close")}</Button>
            <Button variant="primary" disabled={!profile.trim()} onClick={() => void readProfile()}>
              {t("ui.imports.read")}
            </Button>
          </div>
        </>
      );

    case "signing":
    case "listing":
      return (
        <>
          {title}
          <p className={sheet.line} role="status">
            {phase.kind === "signing"
              ? t("ui.imports.account.signing", { service: t(`ui.imports.source.${phase.service === "yandex" ? "yandex-music" : phase.service}`) })
              : t("ui.imports.account.listing")}
          </p>
          <div className={glass.footer}>
            <Button onClick={back}>{t("ui.imports.cancel")}</Button>
          </div>
        </>
      );

    case "pick": {
      const { library, signedIn } = phase;
      const { service, lists } = library;
      const picked = lists.filter((list) => chosen.has(list.id));
      const all = picked.length === lists.length;
      const toggle = (id: string) =>
        setChosen((current) => {
          const next = new Set(current);
          if (!next.delete(id)) next.add(id);
          return next;
        });
      return (
        <>
          <div className={styles.head}>
            <ServiceMark source={service} size={28} />
            <div className={styles.text}>
              <h2 id={headingId} className={glass.title}>
                {library.name}
              </h2>
              <p className={glass.caption}>{t("ui.imports.account.chosen", { chosen: picked.length, all: lists.length })}</p>
            </div>
            {lists.length > 1 ? (
              <button type="button" className={glass.quiet} onClick={() => setChosen(new Set(all ? [] : lists.map((list) => list.id)))}>
                {t(all ? "ui.imports.account.select_none" : "ui.imports.account.select_all")}
              </button>
            ) : null}
          </div>
          {lists.length === 0 ? (
            <p className={sheet.line}>{t("ui.imports.account.nothing_here")}</p>
          ) : (
            <ul ref={listRef} className={`${styles.lists} n-scroll`}>
              {lists.map((list) => (
                <li key={list.id}>
                  <label className={styles.list}>
                    <input type="checkbox" className={styles.box} checked={chosen.has(list.id)} onChange={() => toggle(list.id)} />
                    <span className={styles.tick} aria-hidden="true">
                      <Icon name="check" size={14} />
                    </span>
                    <span className={styles.cover} data-kind={list.kind} aria-hidden="true">
                      {list.cover ? <Cover src={list.cover} size={40} radius={11} /> : <Icon name={list.kind === "likes" ? "liked" : "playlist"} size={18} />}
                    </span>
                    <span className={styles.text}>
                      <b>{nameOf(list, service)}</b>
                      {list.count === undefined ? null : <span>{t("ui.imports.songs", { count: list.count })}</span>}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          {!target && picked.some((list) => list.kind === "likes") ? (
            <div className={styles.likesTo}>
              <span className={glass.caption}>{t("ui.imports.account.likes_to")}</span>
              <TargetSegments kinds={LIKES_TARGETS} chosen={likesTo} onChoose={setLikesTo} />
            </div>
          ) : null}
          {service === "vk" ? <p className={glass.caption}>{t("ui.imports.honesty")}</p> : null}
          <div className={glass.footer}>
            {signedIn ? (
              <button type="button" className={`${glass.quiet} ${glass.start}`} onClick={() => void signOut(service)}>
                {t("ui.imports.account.sign_out")}
              </button>
            ) : null}
            <Button onClick={back}>{t("ui.imports.cancel")}</Button>
            <Button variant="primary" disabled={picked.length === 0} onClick={() => void move(service, picked)}>
              {t("ui.imports.account.move")}
            </Button>
          </div>
        </>
      );
    }

    case "moving": {
      const { progress, service } = phase;
      return (
        <>
          {title}
          <p className={sheet.line} role="status">
            {progress
              ? t("ui.imports.account.moving", { at: progress.at, of: progress.of, name: nameOf(progress.list, service) })
              : t("ui.imports.posting")}
          </p>
          <div className={styles.bar} aria-hidden="true">
            <span style={{ "--done": progress ? (progress.at - 1) / progress.of : 0 } as CSSProperties} />
          </div>
          {progress?.songs ? <p className={glass.caption}>{t("ui.imports.songs", { count: progress.songs })}</p> : null}
          <div className={glass.footer}>
            <Button onClick={back}>{t("ui.imports.account.stop")}</Button>
          </div>
        </>
      );
    }

    case "done": {
      const { summaries, failed } = phase.result;
      const first = summaries[0];
      const only = summaries.length === 1 && first.targetKind === "playlist" ? first.targetId : undefined;
      return (
        <>
          {title}
          <p className={sheet.line} role="status">
            {summaries.length ? t("ui.imports.account.started", { lists: summaries.length }) : t("ui.imports.account.none_started")}
          </p>
          {note ? (
            <p className={sheet.line} role="status">
              {note}
            </p>
          ) : null}
          {failed.length ? (
            <div className={styles.failed}>
              <p className={glass.caption}>{t("ui.imports.account.failed")}</p>
              <ul className="n-scroll">
                {failed.map(({ list, error }) => (
                  <li key={list.id}>
                    <b>{nameOf(list, phase.service)}</b>
                    <span>{why(error)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className={glass.footer}>
            {first ? <Button onClick={() => onOpenReport(first.id)}>{t("ui.imports.open_report")}</Button> : null}
            <Button variant={only ? "secondary" : "primary"} onClick={close}>
              {t("ui.imports.done")}
            </Button>
            {only ? (
              <Button
                variant="primary"
                onClick={() => {
                  close();
                  location.hash = `#${playlistHref(only)}`;
                }}
              >
                {t("ui.imports.open_playlist")}
              </Button>
            ) : null}
          </div>
        </>
      );
    }

    case "error": {
      const { error, service } = phase;
      const expired = service && error instanceof ImportError && error.code === "account_expired";
      return (
        <>
          {title}
          <p className={sheet.line} role="alert">
            {why(error)}
          </p>
          <div className={glass.footer}>
            <Button onClick={close}>{t("ui.imports.close")}</Button>
            <Button
              variant="primary"
              onClick={() => {
                if (expired) void signOut(service).then(() => signIn(service));
                else back();
              }}
            >
              {t(expired ? "ui.imports.account.again" : "ui.imports.try_again")}
            </Button>
          </div>
        </>
      );
    }
  }
}
