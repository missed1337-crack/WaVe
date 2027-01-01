import { useEffect, useState, type JSX, type ReactNode } from "react";
import { StateCard } from "../feedback/StateCard";
import { useCoreStatus } from "../ports/core";
import { useTranslation } from "../ports/i18n";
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

  const signedIn = status ? status.account !== null : null;
  useEffect(() => {
    if (signedIn !== null) remember(signedIn);
    if (signedIn) setSkipped(false);
  }, [signedIn]);

  const asking = signedIn === false && !skipped;
  useEffect(() => {
    useGateStore.setState({ locked: asking });
    return () => useGateStore.setState({ locked: false });
  }, [asking]);

  if (asking) {
    return (
      <StateCard title={t("ui.account.welcome")} line={t("ui.account.welcome_line")} shake={shake}>
        <SignInForm account={null} size="l" onFailed={() => setShake((count) => count + 1)} onSkip={() => setSkipped(true)} />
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
