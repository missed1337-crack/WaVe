/**
 * Runs inside the service's own page after the user has signed in there. The page's session does the reading, so
 * WaVe sees neither the password nor the token: only the lists it asked for. One text for both shells: Electron
 * passes it to executeJavaScript, the Android build puts it into the app's assets (vite.android.config.ts).
 */
export const ACCOUNT_SERVICES = ["yandex", "vk", "soundcloud"] as const;
export type AccountService = (typeof ACCOUNT_SERVICES)[number];

export interface AccountCall {
  /** VK: a method name. SoundCloud and Yandex Music: a path of the web API. */
  path: string;
  params: Record<string, string>;
}

export type AccountAnswer = { ok: true; value: unknown } | { ok: false; error: string };

export const ACCOUNT_SCRIPT = `(() => {
  const VK_METHODS = ["users.get", "audio.get", "audio.getPlaylists", "audio.getPlaylistById"];
  const SC_PATH = /^(me|playlists\\/\\d+|users\\/\\d+\\/(track_likes|playlist_likes|playlists_without_albums|playlists\\/liked_and_owned))$/;
  const refuse = (code) => { throw new Error(code); };

  const vk = {
    signedIn: () => Number(window.vk && window.vk.id) > 0 && typeof (window.vkApi && window.vkApi.api) === "function",
    async call(path, params) {
      if (!VK_METHODS.includes(path)) refuse("not-allowed");
      try {
        return await window.vkApi.api(path, params);
      } catch (error) {
        const api = error && (error.error || error);
        refuse(api && api.error_code ? "vk:" + api.error_code : "network");
      }
    },
  };

  const token = () => {
    const found = /(?:^|;\\s*)oauth_token=([^;]+)/.exec(document.cookie);
    return found ? decodeURIComponent(found[1]) : "";
  };
  const clientId = () => {
    const client = (window.__sc_hydration || []).find((entry) => entry.hydratable === "apiClient");
    if (client && client.data && client.data.id) return client.data.id;
    const found = /"clientId":"([A-Za-z0-9]{20,64})"/.exec(document.documentElement.innerHTML);
    return found ? found[1] : "";
  };
  const soundcloud = {
    signedIn: () => token() !== "" && location.hostname !== "secure.soundcloud.com",
    async call(path, params) {
      if (!SC_PATH.test(path)) refuse("not-allowed");
      const query = new URLSearchParams(params);
      const client = clientId();
      if (client) query.set("client_id", client);
      const answer = await fetch("https://api-v2.soundcloud.com/" + path + "?" + query, { headers: { Authorization: "OAuth " + token() } }).catch(() => refuse("network"));
      if (!answer.ok) refuse("http:" + answer.status);
      return answer.json();
    },
  };

  const YA_PATH = /^(account\\/about|tracks|users\\/\\d+\\/(playlists\\/list|likes\\/playlists|playlists\\/\\d+))$/;
  const yaFetch = async (path, params) => {
    const address = "https://api." + location.hostname + "/" + path;
    let answer;
    if (path === "tracks") {
      // a hundred ids are too long for an address: the page posts them as well
      const body = new FormData();
      for (const id of String(params.trackIds || "").split(",")) body.append("trackIds", id);
      answer = await fetch(address, { method: "POST", body, credentials: "include" }).catch(() => refuse("network"));
    } else {
      const query = String(new URLSearchParams(params));
      answer = await fetch(address + (query ? "?" + query : ""), { credentials: "include" }).catch(() => refuse("network"));
    }
    if (!answer.ok) refuse("http:" + answer.status);
    const value = await answer.json();
    return value && value.result !== undefined ? value.result : value;
  };
  const yandex = {
    // the sign-in cookie is closed to scripts, so the service is asked who is here; the answer is there at the next look
    signedIn() {
      const seen = (window.waveAccount = window.waveAccount || { at: 0, uid: 0 });
      if (!seen.uid && Date.now() - seen.at > 2000) {
        seen.at = Date.now();
        yaFetch("account/about", {}).then((me) => { seen.uid = Number(me && me.uid) || 0; }, () => {});
      }
      return seen.uid > 0;
    },
    async call(path, params) {
      if (!YA_PATH.test(path)) refuse("not-allowed");
      return yaFetch(path, params);
    },
  };

  const services = { yandex, vk, soundcloud };
  return {
    signedIn: (service) => !!services[service].signedIn(),
    call: (service, path, params) =>
      services[service].call(path, params).then(
        (value) => JSON.stringify({ ok: true, value }),
        (error) => JSON.stringify({ ok: false, error: String((error && error.message) || "network").slice(0, 80) }),
      ),
  };
})()`;

const quoted = (value: unknown) => JSON.stringify(value).replace(/[\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`);

export const signedInExpression = (service: AccountService) => `${ACCOUNT_SCRIPT}.signedIn(${quoted(service)})`;

export const callExpression = (service: AccountService, call: AccountCall) => `${ACCOUNT_SCRIPT}.call(${[service, call.path, call.params].map(quoted).join(",")})`;

export function isAccountService(value: unknown): value is AccountService {
  return typeof value === "string" && (ACCOUNT_SERVICES as readonly string[]).includes(value);
}

/** A hundred song ids of Yandex Music, those of a person's own uploads included. */
const MAX_VALUE_CHARS = 4_100;

export function validAccountCall(value: unknown): AccountCall | null {
  const { path, params } = (value ?? {}) as { path?: unknown; params?: unknown };
  if (typeof path !== "string" || path.length > 120 || typeof params !== "object" || params === null || Array.isArray(params)) return null;
  const entries = Object.entries(params);
  if (entries.length > 12 || entries.some(([key, item]) => key.length > 40 || typeof item !== "string" || item.length > MAX_VALUE_CHARS)) return null;
  return { path, params: Object.fromEntries(entries) as Record<string, string> };
}
