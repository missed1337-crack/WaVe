import { useEffect, useState } from "react";
import { getSignInOffer, getYoutube } from "@/youtubeBoot";
import type { Profile } from "@/youtube/account/tv";

export const signOutYoutube = (): Promise<void> => getYoutube().account.disconnect();

export type YoutubeCheck = { ok: true; seconds: string } | { ok: false; reason: "sign_in" | "timeout" | "off" | "other"; detail: string };

const CHECK_REASONS: Record<string, "sign_in" | "timeout" | "off"> = {
  "sign-in-required": "sign_in",
  "worker-timeout": "timeout",
  "account-off": "off",
};

export async function checkYoutubePlayback(): Promise<YoutubeCheck> {
  try {
    const ms = await getYoutube().playback.checkAccount(AbortSignal.timeout(45_000));
    return { ok: true, seconds: (ms / 1000).toFixed(1) };
  } catch (error) {
    const { code, message, status } = error as { code?: string; message?: string; status?: number };
    const detail = [code, status, message !== code ? message : ""].filter(Boolean).join(" · ").slice(0, 160);
    return { ok: false, reason: (code && CHECK_REASONS[code]) || "other", detail };
  }
}

export function openYoutubeSignIn(): void {
  getSignInOffer().open("settings");
}

export function useYoutubeAccount(): { signedIn: boolean; account: Profile | undefined; loading: boolean } {
  const account = getYoutube().account;
  const [signedIn, setSignedIn] = useState(account.status());
  const [profile, setProfile] = useState<Profile | undefined>(undefined);
  const [loading, setLoading] = useState(account.status());
  useEffect(() => {
    const controller = new AbortController();
    const read = () => {
      const linked = account.status();
      setSignedIn(linked);
      if (!linked) {
        setProfile(undefined);
        setLoading(false);
        return;
      }
      setLoading(true);
      account
        .profile(controller.signal)
        .then(setProfile, () => setProfile(undefined))
        .finally(() => setLoading(false));
    };
    read();
    const stop = account.onChange(read);
    return () => {
      controller.abort();
      stop();
    };
  }, [account]);
  return { signedIn, account: profile, loading };
}

type Preferences = ReturnType<ReturnType<typeof getYoutube>["account"]["preferences"]["get"]>;

export function useYoutubePreferences(): [Preferences, (patch: Partial<Preferences>) => void] {
  const account = getYoutube().account;
  const [prefs, setPrefs] = useState(() => account.preferences.get());
  useEffect(() => account.onChange(() => setPrefs(account.preferences.get())), [account]);
  return [prefs, (patch) => void account.preferences.set(patch).then(setPrefs, () => undefined)];
}

export function useSignInOffer() {
  const offer = getSignInOffer();
  const [state, setState] = useState(offer.state);
  useEffect(() => offer.subscribe(setState), [offer]);
  return { state, notNow: () => offer.notNow(), retry: () => offer.retry() };
}
