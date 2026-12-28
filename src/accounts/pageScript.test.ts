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
    for (const bad of [null, {}, { path: 1, params: {} }, { path: "me", params: { a: 1 } }, { path: "me", params: [] }, { path: "x".repeat(200), params: {} }])
      expect(validAccountCall(bad)).toBeNull();
  });
});
