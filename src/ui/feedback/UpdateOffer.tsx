import { Sheet } from "../components/Sheet";
import { useEffect, useState } from "react";
import { useTranslation } from "../ports/i18n";
import { releaseHost, serverRelease, offersEnabled } from "./serverRelease";
import { openExternal, installUpdate, openReleasePage, readUpdate, watchUpdate, type UpdateView } from "../ports/system";
import { useTour } from "../tour/tourStore";
import { STICKY, useToastStore } from "./toastStore";

const ID = "update-offer";
const declined = new Set<string>();
let asked = false;

export function UpdateOffer() {
  const [release, setRelease] = useState<{version:string; url:string} | null>(null);
  const { t, locale } = useTranslation();
  const tourOff = useTour((state) => state.phase === "off");

  useEffect(() => {
    if (!tourOff) return;
    const toasts = useToastStore.getState();
    const offer = (view: UpdateView | null) => {
      if (!view) return;
      const version = { version: view.version ?? "" };
      const later = (key: string) => ({ label: t("ui.update_offer.later"), onClick: () => declined.add(key) });
      if (view.phase === "ready" && view.mode === "install") {
        const key = `ready:${view.version}`;
        if (declined.has(key)) return;
        toasts.show({
          id: ID,
          message: t("ui.update_offer.ready", version),
          variant: "info",
          duration: STICKY,
          later: later(key),
          action: { label: t("ui.update_offer.restart"), onClick: () => void installUpdate() },
        });
      } else if (view.phase === "available") {
        const key = `available:${view.version}`;
        if (declined.has(key)) return;
        const notify = view.mode === "notify";
        toasts.show({
          id: ID,
          message: t("ui.update_offer.available", version),
          variant: "info",
          duration: STICKY,
          later: later(key),
          action: {
            label: t("ui.update_offer.update"),
            onClick: () => {
              asked = !notify;
              void (notify ? openReleasePage() : installUpdate());
            },
          },
        });
      } else if (view.phase === "downloading" && asked) {
        toasts.show({ id: ID, message: t("ui.update_offer.downloading", version), variant: "loader", progress: (view.percent ?? 0) / 100 });
      } else if (asked && (view.phase === "error" || view.phase === "idle")) {
        asked = false;
        toasts.remove(ID);
      }
    };
    const server = releaseHost();
    if (server.startsWith("https://")) {
      let stopped = false;
      const check = async () => {
        if (!offersEnabled()) return;
        const next = await serverRelease();
        if (!stopped && next && !declined.has(next.version)) setRelease(next);
      };
      let checkedAt = 0;
      const run = () => {
        if (document.hidden || Date.now() - checkedAt < 30000) return;
        checkedAt = Date.now();
        void check().catch(() => { checkedAt = 0; });
      };
      run();
      const timer = setInterval(run, 15 * 60000);
      document.addEventListener("visibilitychange", run);
      window.addEventListener("focus", run);
      window.addEventListener("online", run);
      return () => { stopped = true; clearInterval(timer);
        document.removeEventListener("visibilitychange", run);
        window.removeEventListener("focus", run);
        window.removeEventListener("online", run);
      };
    }
    void readUpdate().then(offer);
    return watchUpdate(offer);
  }, [t, tourOff]);

  const ru = locale === "ru";
  const dismiss = () => {
    if (release) declined.add(release.version);
    setRelease(null);
  };
  return <Sheet open={!!release && tourOff} onClose={dismiss} title={ru ? "Доступно обновление WaVe" : "WaVe update available"}
    actions={[
      {label:t("ui.update_offer.later"), onClick:dismiss},
      {label:ru ? "Скачать" : "Download", primary:true, onClick:() => { if (release) openExternal(release.url); dismiss(); }}
    ]}>
    <p>{ru ? "Скачайте и установите WaVe " : "Download and install WaVe "}{release?.version}.</p>
  </Sheet>;
}
