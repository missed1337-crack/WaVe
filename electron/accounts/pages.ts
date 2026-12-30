import type { AccountService } from "../../src/accounts/pageScript";
import { hostMatches } from "../app/requestRules";

const START: Record<AccountService, string> = {
  yandex: "https://passport.yandex.ru/auth?origin=music_web&retpath=https%3A%2F%2Fmusic.yandex.ru%2F",
  vk: "https://vk.com/",
  soundcloud: "https://soundcloud.com/signin",
};

/** Where a kept sign-in is looked at, if not on the sign-in page. */
const HOME: Partial<Record<AccountService, string>> = { yandex: "https://music.yandex.ru/" };

export const startAddress = (service: AccountService, kept: boolean) => (kept && HOME[service]) || START[service];

/** The cookie a finished sign-in leaves. */
export const KEPT_COOKIE: Record<AccountService, string> = { yandex: "Session_id", vk: "remixsid", soundcloud: "oauth_token" };

/** Yandex gives a guest the same cookie with a mark in it. */
export const isKept = (cookie: { value: string }) => cookie.value !== "" && !cookie.value.startsWith("noauth");

const HOSTS: Record<AccountService, readonly string[]> = {
  yandex: ["ru", "by", "kz", "uz", "com"].map((end) => `music.yandex.${end}`),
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
