import type { JSX } from "react";
import type { Tier } from "../beta/betaStore";
import { useTranslation } from "../ports/i18n";
import styles from "./plans.module.css";

export function PlanBadge({ tier }: { tier: Tier }): JSX.Element {
  const { t } = useTranslation();
  return (
    <span className={styles.badge} data-tier={tier}>
      {t(`ui.plans.${tier}.name`)}
    </span>
  );
}
