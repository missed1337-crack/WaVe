import { useState, type JSX } from "react";
import { Button } from "../components/Button";
import { TextField } from "../components/TextField";
import { useTranslation } from "../ports/i18n";
import { isOwnServer, MIN_PASSWORD, ownServer, signInToSync, syncErrorKey, UNREACHABLE_KEY, type SyncStatus } from "../ports/sync";
import styles from "./account.module.css";

interface SignInFormProps {
  /** The account to sign in to again, when the server put this device out. */
  account: SyncStatus["account"];
  size?: "m" | "l";
  onFailed?: () => void;
  /** Offered only once the server did not answer: a server that is down must not lock anybody out of the music. */
  onSkip?: () => void;
}

export function SignInForm({ account, size = "m", onFailed, onSkip }: SignInFormProps): JSX.Element {
  const { t } = useTranslation();
  const own = ownServer();
  // a build made for one server asks only for the name and password
  const asksServer = own === "" || (account !== null && !isOwnServer(account.url));
  const [create, setCreate] = useState(false);
  const [url, setUrl] = useState(account?.url ?? own);
  const [user, setUser] = useState(account?.user ?? "");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const mismatch = create && again !== "" && again !== password;
  const ready = url.trim() !== "" && user.trim() !== "" && password !== "" && (!create || (password.length >= MIN_PASSWORD && again === password));

  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setErrorKey(null);
    try {
      await signInToSync({ url: url.trim(), user: user.trim(), password, create });
    } catch (failure) {
      setErrorKey(syncErrorKey(failure));
      onFailed?.();
    }
    setBusy(false);
  };

  const field = (
    value: string,
    onChange: (next: string) => void,
    labelKey: string,
    maxLength: number,
    more: { secret?: boolean; focus?: boolean; placeholder?: string } = {},
  ) => (
    <TextField
      value={value}
      onChange={(next) => {
        onChange(next);
        setErrorKey(null);
      }}
      label={t(labelKey)}
      placeholder={more.placeholder ?? t(labelKey)}
      type={more.secret ? "password" : "text"}
      size={size}
      autoFocus={more.focus}
      maxLength={maxLength}
      onSubmit={() => void submit()}
    />
  );

  return (
    <div className={styles.form} data-size={size}>
      {asksServer ? field(url, setUrl, "settings.sync.server.title", 300, { placeholder: "192.168.1.5" }) : null}
      {field(user, setUser, "settings.sync.user", 64, { focus: size === "l" })}
      {field(password, setPassword, create ? "settings.sync.new_password" : "settings.sync.password", 128, { secret: true })}
      {create ? field(again, setAgain, "settings.sync.repeat_password", 128, { secret: true }) : null}
      {errorKey || mismatch ? (
        <p className={styles.error} role="alert">
          {t(errorKey ?? "settings.sync.error.mismatch")}
        </p>
      ) : null}
      <Button variant="primary" size={size === "l" ? "m" : "s"} disabled={busy || !ready} onClick={() => void submit()}>
        {t(create ? "settings.sync.create" : "settings.sync.sign_in")}
      </Button>
      <Button
        variant="text"
        size="s"
        disabled={busy}
        onClick={() => {
          setCreate(!create);
          setErrorKey(null);
        }}
      >
        {t(create ? "settings.sync.have_account" : "settings.sync.no_account")}
      </Button>
      {onSkip && errorKey === UNREACHABLE_KEY ? (
        <Button variant="text" size="s" onClick={onSkip}>
          {t("ui.account.skip")}
        </Button>
      ) : null}
    </div>
  );
}
