import { useState, type JSX } from "react";
import { useCoverSrc } from "../../ports/covers";
import { useTranslation } from "../../ports/i18n";
import { checkYoutubePlayback, openYoutubeSignIn, signOutYoutube, useYoutubeAccount, useYoutubePreferences, type YoutubeCheck } from "../../ports/youtube";
import { SettingGroup, SettingRow, Switch } from "./controls";
import styles from "./sections.module.css";

function AccountCard(): JSX.Element {
  const { t } = useTranslation();
  const { signedIn, account, loading } = useYoutubeAccount();
  const [leaving, setLeaving] = useState(false);
  const photo = useCoverSrc(account?.avatarUrl ?? undefined);

  const signOut = () => {
    setLeaving(true);
    void signOutYoutube().finally(() => setLeaving(false));
  };

  return (
    <div className={styles.account}>
      {loading ? <span className={styles.avatar} data-loading="" /> : photo ? <img className={styles.avatar} src={photo} alt="" /> : null}
      <span className={styles.accountText}>
        {loading ? (
          <>
            <span className={styles.skeleton} style={{ width: 110, height: 14 }} />
            <span className={styles.skeleton} style={{ width: 160, height: 11 }} />
          </>
        ) : (
          <>
            <span className={styles.accountName}>{signedIn ? (account?.name ?? "") : t("settings.youtube.signed_out_title")}</span>
            <span className={styles.accountSub}>{signedIn ? (account?.email ?? account?.handle ?? "") : t("settings.youtube.signed_out_description")}</span>
          </>
        )}
      </span>
      {signedIn ? (
        <button type="button" className={styles.accountAction} data-quiet="" disabled={leaving} onClick={signOut}>
          {t("settings.youtube.sign_out")}
        </button>
      ) : (
        <button type="button" className={styles.accountAction} onClick={openYoutubeSignIn}>
          {t("settings.youtube.sign_in")}
        </button>
      )}
    </div>
  );
}

function PlaybackCheck(): JSX.Element | null {
  const { t } = useTranslation();
  const { signedIn } = useYoutubeAccount();
  const [state, setState] = useState<"idle" | "running" | YoutubeCheck>("idle");
  if (!signedIn) return null;
  const text =
    state === "idle"
      ? t("settings.youtube.check.description")
      : state === "running"
        ? t("settings.youtube.check.running")
        : state.ok
          ? t("settings.youtube.check.ok", { seconds: state.seconds })
          : `${t(`settings.youtube.check.${state.reason}`)} (${state.detail})`;
  const run = () => {
    setState("running");
    void checkYoutubePlayback().then(setState);
  };
  return (
    <SettingRow
      title={t("settings.youtube.check.title")}
      description={text}
      explained
      control={
        <button type="button" className={styles.accountAction} disabled={state === "running"} onClick={run}>
          {t("settings.youtube.check.run")}
        </button>
      }
    />
  );
}

export function YoutubeSection(): JSX.Element {
  const { t } = useTranslation();
  const [prefs, setPrefs] = useYoutubePreferences();
  const toggle = (key: string, checked: boolean, onChange: (next: boolean) => void, explained = true) => (
    <SettingRow
      title={t(`settings.youtube.${key}.title`)}
      description={t(`settings.youtube.${key}.description`)}
      titleKey={`settings.youtube.${key}.title`}
      descKey={`settings.youtube.${key}.description`}
      explained={explained}
      control={<Switch label={t(`settings.youtube.${key}.title`)} checked={checked} onChange={onChange} />}
    />
  );

  return (
    <>
      <SettingGroup label={t("settings.youtube.section_playback")}>
        <AccountCard />
      </SettingGroup>
      <SettingGroup label={t("settings.page.youtube_use")}>
        {toggle("account_playback", prefs.playThroughAccount, (on) => setPrefs({ playThroughAccount: on }))}
        <PlaybackCheck />
        {toggle("prompt_sign_in", prefs.offerSignIn, (on) => setPrefs({ offerSignIn: on }))}
        {toggle("sync_library", prefs.showAccountPlaylists, (on) => setPrefs({ showAccountPlaylists: on }), false)}
      </SettingGroup>
    </>
  );
}
