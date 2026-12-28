import type { AccountService } from "../../src/accounts/pageScript";
import { hostMatches } from "../app/requestRules";

export const START: Record<AccountService, string> = {
  vk: "https://vk.com/",
  soundcloud: "https://soundcloud.com/signin",
};

/** The cookie a finished sign-in leaves. */
export const KEPT_COOKIE: Record<AccountService, string> = { vk: "remixsid", soundcloud: "oauth_token" };

const HOSTS: Record<AccountService, readonly string[]> = {
  vk: ["vk.com", "www.vk.com", "m.vk.com", "vk.ru", "www.vk.ru", "m.vk.ru"],
  soundcloud: ["soundcloud.com", "m.soundcloud.com"],
};

/** The script runs on the service's own pages only, never on a page the sign-in led to. */
export function onServicePage(service: AccountService, address: string): boolean {
  try {
    const url = new URL(address);
    return url.protocol === "https:" && url.port === "" && hostMatches(url.hostname, HOSTS[service]);
  } catch {
    return false;
  }
}
