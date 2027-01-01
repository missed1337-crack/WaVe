import { useState, type JSX } from "react";
import { useSync } from "../ports/sync";
import { AdminWindow } from "./AdminWindow";
import { useAgreement } from "../legal/agreementStore";
import { useAdminWindow, useShareQuestion } from "./adminState";
import { ShareSheet } from "./ShareSheet";
import { FreeNote } from "../free/FreeNote";

/** What the account opens over the app: it outlives the account's own small panel. */
export function AccountWindows(): JSX.Element {
  const account = useSync()?.account;
  const open = useAdminWindow((state) => state.open);
  return (
    <>
      <ShareQuestion />
      <FreeNote />
      <AdminWindow open={open && account?.admin === true} onClose={() => useAdminWindow.setState({ open: false })} />
    </>
  );
}

/** Nothing is sent before a yes. Closed without an answer, it comes back with the next start. */
function ShareQuestion(): JSX.Element {
  const status = useSync();
  const [later, setLater] = useState(false);
  const asked = useShareQuestion((state) => state.open);
  const account = status?.account;
  const agreed = useAgreement((state) => state.accepted);
  const settled = status?.lastError !== "signed_out" && status?.lastError !== "banned";
  return (
    <ShareSheet
      open={settled && agreed && !!account && (asked || (!later && account.sharePlays === null))}
      onClose={() => {
        setLater(true);
        useShareQuestion.setState({ open: false });
      }}
    />
  );
}
