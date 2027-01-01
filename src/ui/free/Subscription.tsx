import type { JSX } from "react";
import { useTranslation } from "../ports/i18n";
import { blowSwarm } from "../swarm/swarmStore";
import { Breakable } from "./Breakable";
import { useFree } from "./freeState";

export function Subscription({ className, onLeave }: { className?: string; /** The menu it stands in may close. */ onLeave?(): void }): JSX.Element {
  const { t } = useTranslation();
  const broken = useFree((state) => state.broken);
  return (
    <Breakable
      broken={broken}
      label={t("ui.free.subscription")}
      hint={t("ui.free.hint")}
      free={t("ui.free.button")}
      className={className}
      onBurst={(at) => blowSwarm({ ...at, force: 2.2 })}
      onBroken={() => useFree.setState({ broken: true })}
      onFree={() => {
        onLeave?.();
        useFree.setState({ noteOpen: true });
      }}
    />
  );
}
