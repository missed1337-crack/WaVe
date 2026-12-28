import { useState, type JSX } from "react";
import { Sheet } from "../components/Sheet";
import { useToastStore } from "../feedback/toastStore";
import { useTranslation } from "../ports/i18n";
import { sharePlays, syncErrorKey, useSync } from "../ports/sync";
import { AdminWindow } from "./AdminWindow";
import { useAdminWindow } from "./adminState";

/** What the account opens over the app: it outlives the account's own small panel. */
export function AccountWindows(): JSX.Element {
  const account = useSync()?.account;
  const open = useAdminWindow((state) => state.open);
  return (
    <>
      <ShareQuestion />
      <AdminWindow open={open && account?.admin === true} onClose={() => useAdminWindow.setState({ open: false })} />
    </>
  );
}

/** Nothing is sent before a yes. Closed without an answer, it comes back with the next start. */
function ShareQuestion(): JSX.Element {
  const { t } = useTranslation();
  const status = useSync();
  const [later, setLater] = useState(false);
  const [busy, setBusy] = useState(false);
  const answer = async (share: boolean) => {
    setBusy(true);
    try {
      await sharePlays(share);
    } catch (error) {
      useToastStore.getState().show({ message: t(syncErrorKey(error)), variant: "error" });
    }
    setBusy(false);
  };
  return (
    <Sheet
      open={!later && status?.account?.sharePlays === null && status.lastError !== "signed_out" && status.lastError !== "banned"}
      onClose={() => setLater(true)}
      title={t("ui.account.share_title")}
      actions={[
        { label: t("ui.account.share_no"), disabled: busy, onClick: () => void answer(false) },
        { label: t("ui.account.share_yes"), primary: true, disabled: busy, onClick: () => void answer(true) },
      ]}
    >
      {t("ui.account.share_text")}
    </Sheet>
  );
}
