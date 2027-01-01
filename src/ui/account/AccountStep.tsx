import { useEffect, useRef, useState, type JSX, type ReactNode } from "react";
import { StateCard } from "../feedback/StateCard";
import { useCoreStatus } from "../ports/core";
import { useTranslation } from "../ports/i18n";
import { onWeb, reloadPage } from "../ports/platform";
import { ownServer, readSync, useSync } from "../ports/sync";
import { useGateStore } from "../screens/lock/gateState";
import { AgreementWindows } from "../legal/AgreementWindows";
import { AccountWindows } from "./AccountWindows";
import { SignInForm } from "./SignInForm";

const KNOWN_KEY = "nuvo_account_known_v1";

function known(): boolean {
  try {
    return localStorage.getItem(KNOWN_KEY) === "1";
  } catch {
    return false;
  }
}

function remember(signedIn: boolean): void {
  try {
    if (signedIn) localStorage.setItem(KNOWN_KEY, "1");
    else localStorage.removeItem(KNOWN_KEY);
  } catch {
    // storage blocked: the page only waits for the core a moment longer
  }
}

/** The first step of a build made for one server: nobody is in without an account. Without such a server it lets everybody by. */
export function AccountStep({ children }: { children: ReactNode }): JSX.Element {
  return (
    <>
      {ownServer() === "" ? (
        <>
          {children}
          <AccountWindows />
        </>
      ) : (
        <Step>{children}</Step>
      )}
      <AgreementWindows />
    </>
  );
}

function Step({ children }: { children: ReactNode }): JSX.Element | null {
  const { t } = useTranslation();
  const core = useCoreStatus();
  const status = useSync();
  const [skipped, setSkipped] = useState(false);
  const [failed, setFailed] = useState(false);
  const [shake, setShake] = useState(0);

  useEffect(() => {
    if (core !== "ready") return;
    readSync().then(
      () => setFailed(false),
      () => setFailed(true),
    );
  }, [core]);

  // the website refuses everything to an account that was closed or signed out elsewhere, so there is no app to show
  const shut = onWeb && (status?.lastError === "signed_out" || status?.lastError === "banned");
  const signedIn = status ? status.account !== null && !shut : null;
  useEffect(() => {
    if (signedIn !== null) remember(signedIn);
    if (signedIn) setSkipped(false);
  }, [signedIn]);

  const asking = signedIn === false && !skipped;
  const asked = useRef(false);
  useEffect(() => {
    if (asking) asked.current = true;
    // what was read before the sign-in was refused by the website: everything starts again
    else if (onWeb && asked.current && signedIn) reloadPage();
  }, [asking, signedIn]);
  useEffect(() => {
    useGateStore.setState({ locked: asking });
    return () => useGateStore.setState({ locked: false });
  }, [asking]);

  if (asking) {
    return (
      <StateCard title={t("ui.account.welcome")} line={t(onWeb ? "ui.account.welcome_line_web" : "ui.account.welcome_line")} shake={shake}>
        <SignInForm account={null} size="l" onFailed={() => setShake((count) => count + 1)} onSkip={onWeb ? undefined : () => setSkipped(true)} />
      </StateCard>
    );
  }
  // whoever was signed in last time sees the app at once; a core that does not answer has its own message
  if (signedIn === null && !known() && !failed && core !== "failed") return null;
  return (
    <>
      {children}
      <AccountWindows />
    </>
  );
}
