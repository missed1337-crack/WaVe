import type { JSX } from "react";
import { Sheet } from "../components/Sheet";
import { readPaper } from "../legal/agreementStore";
import { useTranslation } from "../ports/i18n";
import { useFree } from "./freeState";
import styles from "./free.module.css";

/** What a free player means, in a few plain lines. */
export function FreeNote(): JSX.Element {
  const { t } = useTranslation();
  const open = useFree((state) => state.noteOpen);
  const close = () => useFree.setState({ noteOpen: false });
  return (
    <Sheet
      open={open}
      onClose={close}
      title={t("ui.free.button")}
      actions={[
        {
          label: t("ui.agreement.title"),
          onClick: () => {
            close();
            readPaper("agreement");
          },
        },
        { label: t("ui.free.ok"), primary: true, onClick: close },
      ]}
    >
      <div className={styles.note}>
        <p>{t("ui.free.note_all")}</p>
        <p>{t("ui.free.note_risk")}</p>
        <p>{t("ui.free.note_ai")}</p>
      </div>
    </Sheet>
  );
}
