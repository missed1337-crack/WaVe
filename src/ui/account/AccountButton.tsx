import { useRef, useState, type CSSProperties, type JSX } from "react";
import { Popover } from "../components/Popover";
import { Tooltip } from "../components/Tooltip";
import { useTranslation } from "../ports/i18n";
import { useSync } from "../ports/sync";
import { useGateStore } from "../screens/lock/gateState";
import { AccountPanel } from "./AccountPanel";
import { useTier } from "../beta/betaStore";
import plans from "../plans/plans.module.css";
import { Avatar } from "./Avatar";
import styles from "./account.module.css";

export function AccountButton({
  className,
  nameClass,
}: {
  className: string;
  /** Set where the name is written beside the picture. */ nameClass?: string;
}): JSX.Element {
  const { t } = useTranslation();
  const status = useSync();
  const tier = useTier();
  const gated = useGateStore((state) => state.locked);
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const label = t("ui.account.title");

  return (
    <>
      <Tooltip text={status?.lastError ? t(`settings.sync.state.${status.lastError}`) : label}>
        <button
          ref={anchor}
          type="button"
          aria-label={label}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={className}
          data-no-window-drag
          disabled={gated}
          onClick={() => setOpen(!open)}
        >
          <span className={styles.badged} data-warn={status?.lastError ? "" : undefined}>
            {tier ? (
              <span className={plans.ringed} data-tier={tier} style={{ "--ring": "2px" } as CSSProperties}>
                <Avatar account={status?.account ?? null} size={30} />
              </span>
            ) : (
              <Avatar account={status?.account ?? null} size={30} />
            )}
          </span>
          {nameClass ? (
            <span className={nameClass} aria-hidden="true">
              {status?.account?.user ?? label}
            </span>
          ) : null}
        </button>
      </Tooltip>
      <Popover className={styles.accountFrame} open={open && !gated} anchor={anchor.current} onClose={close} title={label} width={380}>
        <AccountPanel onClose={close} />
      </Popover>
    </>
  );
}
