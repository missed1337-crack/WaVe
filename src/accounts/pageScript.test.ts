// @vitest-environment node
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { callExpression, signedInExpression, validAccountCall, type AccountCall, type AccountService } from "./pageScript";

function page(globals: Record<string, unknown>) {
  const context = vm.createContext({ URLSearchParams, JSON, location: { hostname: "soundcloud.com" }, document: { cookie: "" }, ...globals });
  vm.runInContext("globalThis.window = globalThis", context);
  return {
    signedIn: (service: AccountService) => vm.runInContext(signedInExpression(service), context) as boolean,
    call: async (service: AccountService, call: AccountCall) => JSON.parse(await (vm.runInContext(callExpression(service, call), context) as Promise<string>)),
  };
}

describe("the script run in a service's page", () => {
  it("knows a VK guest from a person, and reads through the page's own client", async () => {
    const api = vi.fn(async () => ({ count: 1 }));
    expect(page({ vk: { id: 0 }, vkApi: { api } }).signedIn("vk")).toBe(false);
    expect(page({}).signedIn("vk")).toBe(false);
    const signed = page({ vk: { id: 5 }, vkApi: { api } });
    expect(signed.signedIn("vk")).toBe(true);
    expect(await signed.call("vk", { path: "audio.get", params: { owner_id: "5" } })).toEqual({ ok: true, value: { count: 1 } });
    expect(api).toHaveBeenCalledWith("audio.get", { owner_id: "5" });
  });

  it("asks VK only for lists, and names VK's error by its number", async () => {
    const api = vi.fn(async () => Promise.reject(Object.assign(new Error("x"), { type: "api_error", error: { error_code: 201 } })));
    const signed = page({ vk: { id: 5 }, vkApi: { api } });
    expect(await signed.call("vk", { path: "audio.get", params: {} })).toEqual({ ok: false, error: "vk:201" });
    api.mockClear();
    expect(await signed.call("vk", { path: "messages.send", params: {} })).toEqual({ ok: false, error: "not-allowed" });
    expect(api).not.toHaveBeenCalled();
  });

  it("reads SoundCloud with the page's sign-in, which stays in the page", async () => {
    const fetch = vi.fn(async (_url: string, _init: unknown) => ({ ok: true, json: async () => ({ id: 9 }) }));
    const signed = page({ fetch, document: { cookie: "a=1; oauth_token=2-3-4" }, __sc_hydration: [{ hydratable: "apiClient", data: { id: "abc" } }] });
    expect(page({ fetch }).signedIn("soundcloud")).toBe(false);
    expect(signed.signedIn("soundcloud")).toBe(true);
    expect(await signed.call("soundcloud", { path: "users/9/track_likes", params: { limit: "100" } })).toEqual({ ok: true, value: { id: 9 } });
    expect(fetch).toHaveBeenCalledWith("https://api-v2.soundcloud.com/users/9/track_likes?limit=100&client_id=abc", { headers: { Authorization: "OAuth 2-3-4" } });
  });

  it("refuses any other SoundCloud path and passes the status on", async () => {
    const fetch = vi.fn(async () => ({ ok: false, status: 401 }));
    const signed = page({ fetch, document: { cookie: "oauth_token=t", documentElement: { innerHTML: "" } } });
    for (const path of ["me/../x", "users/9/followers", "playlists/1/../../me", "https://example.org"])
      expect(await signed.call("soundcloud", { path, params: {} })).toEqual({ ok: false, error: "not-allowed" });
    expect(fetch).not.toHaveBeenCalled();
    expect(await signed.call("soundcloud", { path: "me", params: {} })).toEqual({ ok: false, error: "http:401" });
  });

  it("asks Yandex Music who is signed in, and the next look knows", async () => {
    let answer: unknown = { result: { hasPlus: false } };
    const fetch = vi.fn(async (_url: string, _init: unknown) => ({ ok: true, json: async () => answer }));
    let now = 10_000;
    const guest = page({ fetch, location: { hostname: "music.yandex.ru" }, Date: { now: () => now } });
    expect(guest.signedIn("yandex")).toBe(false);
    await new Promise((done) => setTimeout(done));
    expect(guest.signedIn("yandex")).toBe(false);
    expect(fetch).toHaveBeenCalledOnce();
    answer = { result: { uid: 7 } };
    now += 2_500;
    expect(guest.signedIn("yandex")).toBe(false);
    await new Promise((done) => setTimeout(done));
    expect(guest.signedIn("yandex")).toBe(true);
    expect(fetch).toHaveBeenLastCalledWith("https://api.music.yandex.ru/account/about", { credentials: "include" });
  });

  it("reads Yandex Music's lists only, and posts long rows of ids", async () => {
    const fetch = vi.fn(async (_url: string, _init: { body?: FormData }) => ({ ok: true, json: async () => ({ result: [{ id: 1 }] }) }));
    const signed = page({ fetch, FormData, location: { hostname: "music.yandex.by" } });
    expect(await signed.call("yandex", { path: "users/7/playlists/3", params: { richTracks: "false" } })).toEqual({ ok: true, value: [{ id: 1 }] });
    expect(fetch).toHaveBeenLastCalledWith("https://api.music.yandex.by/users/7/playlists/3?richTracks=false", { credentials: "include" });
    await signed.call("yandex", { path: "tracks", params: { trackIds: "1,2" } });
    expect(fetch.mock.lastCall?.[0]).toBe("https://api.music.yandex.by/tracks");
    expect(fetch.mock.lastCall?.[1].body?.getAll("trackIds")).toEqual(["1", "2"]);
    fetch.mockClear();
    for (const path of ["users/7/likes/tracks/add", "users/7/playlists/3/delete", "account/settings", "users/7/playlists/3/../../x"])
      expect(await signed.call("yandex", { path, params: {} })).toEqual({ ok: false, error: "not-allowed" });
    expect(fetch).not.toHaveBeenCalled();
    const blocked = page({ fetch: async () => ({ ok: false, status: 451 }), location: { hostname: "music.yandex.ru" } });
    expect(await blocked.call("yandex", { path: "account/about", params: {} })).toEqual({ ok: false, error: "http:451" });
  });

  it("keeps quotes in a parameter inside the text", async () => {
    const api = vi.fn(async () => 1);
    const nasty = '");globalThis.hit=1;("\u2028';
    await page({ vk: { id: 5 }, vkApi: { api } }).call("vk", { path: "audio.get", params: { access_key: nasty } });
    expect(api).toHaveBeenCalledWith("audio.get", { access_key: nasty });
  });
});

describe("validAccountCall", () => {
  it("takes a short path with text parameters only", () => {
    expect(validAccountCall({ path: "me", params: { a: "1" } })).toEqual({ path: "me", params: { a: "1" } });
    for (const bad of [null, {}, { path: 1, params: {} }, { path: "me", params: { a: 1 } }, { path: "me", params: [] }, { path: "x".repeat(200), params: {} }, { path: "me", params: { a: "x".repeat(5_000) } }])
      expect(validAccountCall(bad)).toBeNull();
  });
});
