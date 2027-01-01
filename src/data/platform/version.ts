import { useEffect, useState } from "react";
import { version } from "../../../package.json";

export const APP_VERSION: string = version;

/** What people call this release. The number goes on growing: updates and Android do not accept a smaller one. */
export const RELEASE_NAME = "1.0 rebuild";

/** The name of a version for people; other versions than the one that runs are known by their number. */
export const releaseName = (of: string): string => (of === APP_VERSION ? RELEASE_NAME : of);

export function useAppVersion(): string {
  const [current, setCurrent] = useState(APP_VERSION);
  useEffect(() => {
    let live = true;
    window.nuvoShell
      ?.getAppInfo()
      .then((info) => {
        if (live && info.version) setCurrent(info.version);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return current;
}

export function useAppEdition(): "plain" | "encrypted" | null {
  const [edition, setEdition] = useState<"plain" | "encrypted" | null>(null);
  useEffect(() => {
    let live = true;
    window.nuvoShell
      ?.getAppInfo()
      .then((info) => {
        if (live) setEdition(info.edition);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return edition;
}
