import { useState, type JSX } from "react";
import { Sheet } from "../components/Sheet";
import { useToastStore } from "../feedback/toastStore";
import { useTranslation } from "../ports/i18n";
import { sharePlays, syncErrorKey } from "../ports/sync";

/** Explains what counting on every device means for the listener's privacy, and takes the answer. */
export function ShareSheet({ open, onClose }: { open: boolean; onClose(): void }): JSX.Element {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const answer = async (share: boolean, past = false) => {
    setBusy(true);
    try {
      await sharePlays(share, past);
      onClose();
    } catch (error) {
      useToastStore.getState().show({ message: t(syncErrorKey(error)), variant: "error" });
    }
    setBusy(false);
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("ui.account.share_title")}
      actions={[
        { label: t("ui.account.share_no"), disabled: busy, onClick: () => void answer(false) },
        { label: t("ui.account.share_yes_past"), disabled: busy, onClick: () => void answer(true, true) },
        { label: t("ui.account.share_yes"), primary: true, disabled: busy, onClick: () => void answer(true) },
      ]}
    >
      {t("ui.account.share_text")}
    </Sheet>
  );
}
