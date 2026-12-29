import { useEffect, useState, type JSX, type ReactNode } from "react";
import { Button } from "../components/Button";
import { Toggle } from "../components/Toggle";
import { TextField } from "../components/TextField";
import { useToastStore } from "../feedback/toastStore";
import { Icon } from "../icons/Icon";
import type { IconName } from "../icons";
import { useTranslation } from "../ports/i18n";
import { playerEngine } from "../ports/player";
import { useProfilesStore } from "../ports/profiles";
import {
  changeSyncPassword,
  MIN_PASSWORD,
  pickAccountPicture,
  readSync,
  removeAccountPicture,
  renameAccount,
  setAccountPicture,
  sharePlays,
  signOutOfSync,
  syncErrorKey,
  syncNow,
  useSync,
  WRONG_PASSWORD_KEY,
  type SyncStatus,
} from "../ports/sync";
import { useAdminWindow, useShareQuestion } from "./adminState";
import { useTier } from "../beta/betaStore";
import { PlanBadge } from "../plans/PlanBadge";
import { usePlans } from "../plans/plansState";
import plans from "../plans/plans.module.css";
import { Avatar } from "./Avatar";
import { SignInForm } from "./SignInForm";
import styles from "./account.module.css";

type Editor = "name" | "password";
type Account = NonNullable<SyncStatus["account"]>;

function Row({ icon, label, expanded, onClick }: { icon: IconName; label: string; expanded?: boolean; onClick(): void }): JSX.Element {
  return (
    <button type="button" className={styles.row} aria-expanded={expanded} onClick={onClick}>
      <Icon name={icon} size={16} />
      <span>{label}</span>
    </button>
  );
}

export function AccountPanel({ onClose }: { onClose(): void }): JSX.Element {
  const { t } = useTranslation();
  const status = useSync();
  const openProfiles = useProfilesStore((state) => state.openPicker);
  useEffect(() => {
    readSync().catch(() => undefined);
  }, []);

  const account = status?.account ?? null;
  const signedOut = status?.lastError === "signed_out";
  const profiles = (
    <Row
      icon="grid"
      label={t("ui.profiles.switch")}
      onClick={() => {
        onClose();
        openProfiles();
      }}
    />
  );
  return (
    <div className={styles.panel}>
      {account ? (
        <SignedIn
          key={account.url}
          account={account}
          warning={status?.lastError ? t(`settings.sync.state.${status.lastError}`) : null}
          settled={!signedOut && status?.lastError !== "banned"}
          onClose={onClose}
        >
          {signedOut ? <SignInForm account={account} /> : null}
          {profiles}
        </SignedIn>
      ) : (
        <>
          <p className={styles.note}>{t("ui.account.welcome_line")}</p>
          <SignInForm account={null} />
          {profiles}
        </>
      )}
    </div>
  );
}

interface SignedInProps {
  account: Account;
  warning: string | null;
  /** The server knows this device: name, password and picture can be changed. */
  settled: boolean;
  onClose(): void;
  children: ReactNode;
}

function SignedIn({ account, warning, settled, onClose, children }: SignedInProps): JSX.Element {
  const { t } = useTranslation();
  const syncing = useSync()?.running;
  const tier = useTier();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>, done?: () => void, wrongPasswordKey?: string) => {
    if (busy) return;
    setBusy(true);
    setErrorKey(null);
    try {
      await action();
      done?.();
    } catch (failure) {
      const key = syncErrorKey(failure);
      setErrorKey(wrongPasswordKey && key === WRONG_PASSWORD_KEY ? wrongPasswordKey : key);
    }
    setBusy(false);
  };
  const toggle = (next: Editor) => () => {
    setErrorKey(null);
    setEditor(editor === next ? null : next);
  };
  const saved = (messageKey: string) => () => {
    setEditor(null);
    useToastStore.getState().show({ message: t(messageKey), variant: "checkmark" });
  };
  const pick = async () => {
    const file = await pickAccountPicture();
    if (file) await run(() => setAccountPicture(file));
  };
  const signOut = () =>
    run(async () => {
      playerEngine.pause();
      await signOutOfSync();
    }, onClose);

  return (
    <>
      <div className={styles.head}>
        <button type="button" className={styles.picture} aria-label={t("ui.account.picture")} disabled={busy || !settled} onClick={() => void pick()}>
          {tier ? (
            <span className={plans.ringed} data-tier={tier}>
              <Avatar account={account} size={72} />
            </span>
          ) : (
            <Avatar account={account} size={72} />
          )}
          {settled ? (
            <span className={styles.pictureBadge} aria-hidden="true">
              <Icon name="edit" size={16} />
            </span>
          ) : null}
        </button>
        <span className={styles.who}>
          <span className={`${styles.name} ${plans.name}`} data-tier={tier ?? undefined}>
            {account.user}
          </span>
          {tier ? <PlanBadge tier={tier} /> : null}
        </span>
      </div>
      <Row
        icon="verified-badge"
        label={t("ui.plans.row")}
        onClick={() => {
          onClose();
          usePlans.setState({ open: true });
        }}
      />
      {settled && account.admin ? (
        <Row
          icon="stats"
          label={t("ui.admin.title")}
          onClick={() => {
            onClose();
            useAdminWindow.setState({ open: true });
          }}
        />
      ) : null}
      {settled ? (
        <button type="button" className={styles.row} disabled={busy || syncing} onClick={() => void run(syncNow)}>
          <Icon name="refresh" size={16} />
          <span aria-live="polite">{t(syncing ? "settings.sync.running" : "settings.sync.now")}</span>
        </button>
      ) : null}
      {warning ? (
        <p className={styles.warning} role="status">
          {warning}
        </p>
      ) : null}
      {errorKey ? (
        <p className={styles.error} role="alert">
          {t(errorKey)}
        </p>
      ) : null}
      {settled ? (
        <>
          <Row icon="image" label={t("ui.account.picture")} onClick={() => void pick()} />
          {account.avatar ? <Row icon="trash" label={t("ui.account.remove_picture")} onClick={() => void run(removeAccountPicture)} /> : null}
          <Row icon="edit" label={t("ui.account.rename")} expanded={editor === "name"} onClick={toggle("name")} />
          {editor === "name" ? (
            <NameEditor name={account.user} busy={busy} onSave={(name) => void run(() => renameAccount(name), saved("ui.account.renamed"))} />
          ) : null}
          <Row icon="lock" label={t("ui.account.password")} expanded={editor === "password"} onClick={toggle("password")} />
          {editor === "password" ? (
            <PasswordEditor
              busy={busy}
              onSave={(current, next) => void run(() => changeSyncPassword(current, next), saved("ui.account.password_changed"), "ui.account.wrong_current")}
            />
          ) : null}
          <div className={styles.share}>
            <Toggle
              checked={account.sharePlays === true}
              disabled={busy}
              label={t("ui.account.share")}
              onChange={(share) => {
                if (!share) return void run(() => sharePlays(false));
                onClose();
                useShareQuestion.setState({ open: true });
              }}
            />
          </div>
          {account.sharePlays && !account.sharePast ? (
            <Row icon="clock" label={t("ui.account.share_past")} onClick={() => void run(() => sharePlays(true, true))} />
          ) : null}
        </>
      ) : null}
      {children}
      <Row icon="export" label={t("settings.sync.sign_out")} onClick={() => void signOut()} />
    </>
  );
}

function NameEditor({ name, busy, onSave }: { name: string; busy: boolean; onSave(name: string): void }): JSX.Element {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(name);
  const wanted = draft.trim();
  const ready = !busy && wanted !== "" && wanted !== name;
  const save = () => ready && onSave(wanted);
  return (
    <div className={styles.editor}>
      <TextField
        value={draft}
        onChange={setDraft}
        label={t("ui.account.new_name")}
        placeholder={t("ui.account.new_name")}
        maxLength={64}
        autoFocus
        onSubmit={save}
      />
      <Button size="s" variant="primary" disabled={!ready} onClick={save}>
        {t("ui.account.save")}
      </Button>
    </div>
  );
}

function PasswordEditor({ busy, onSave }: { busy: boolean; onSave(current: string, next: string): void }): JSX.Element {
  const { t } = useTranslation();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const ready = !busy && current !== "" && next.length >= MIN_PASSWORD && next === again;
  const save = () => ready && onSave(current, next);
  const field = (value: string, onChange: (value: string) => void, key: string, autoFocus = false) => (
    <TextField value={value} onChange={onChange} label={t(key)} placeholder={t(key)} type="password" maxLength={128} autoFocus={autoFocus} onSubmit={save} />
  );
  return (
    <div className={styles.editor}>
      {field(current, setCurrent, "ui.account.current_password", true)}
      {field(next, setNext, "ui.account.next_password")}
      {field(again, setAgain, "settings.sync.repeat_password")}
      {again !== "" && again !== next ? (
        <p className={styles.error} role="alert">
          {t("settings.sync.error.mismatch")}
        </p>
      ) : null}
      <p className={styles.hint}>{t("ui.account.password_hint")}</p>
      <Button size="s" variant="primary" disabled={!ready} onClick={save}>
        {t("ui.account.save")}
      </Button>
    </div>
  );
}
