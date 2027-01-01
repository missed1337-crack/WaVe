// @vitest-environment jsdom
import { act, type JSX } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { syncStatus, type SyncStatus } from "@/data/library/sync";
import { CoreError } from "@/imports/core";
import { useAgreement } from "../legal/agreementStore";
import { useGateStore } from "../screens/lock/gateState";
import { AccountButton } from "./AccountButton";
import { AccountPanel } from "./AccountPanel";
import { AccountStep } from "./AccountStep";
import { useAdminWindow } from "./adminState";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const OWN = "https://music.example.com";
const anna = { url: OWN, user: "anna", avatar: null, admin: false, sharePlays: false };
const status = (patch: Partial<SyncStatus> = {}): SyncStatus => ({ account: null, running: false, lastSyncAt: null, lastError: null, changes: 0, ...patch });

const mocks = vi.hoisted(() => ({ coreRequest: vi.fn(), pause: vi.fn(), show: vi.fn(), pick: vi.fn(), square: vi.fn(), core: "ready" }));
vi.mock("@/data/core/request", () => ({ coreRequest: mocks.coreRequest, CORE_BASE_URL: "nuvo-core://local" }));
vi.mock("../ports/i18n", () => ({ useTranslation: () => ({ t: (key: string) => key, locale: "ru" }) }));
vi.mock("../ports/core", () => ({ useCoreStatus: () => mocks.core }));
vi.mock("../ports/player", () => ({ usePlaying: () => false, playerEngine: { pause: mocks.pause } }));
vi.mock("../ports/playlistTools", () => ({ pickPicture: mocks.pick, squarePicture: mocks.square }));
vi.mock("../feedback/toastStore", () => ({ useToastStore: { getState: () => ({ show: mocks.show }) } }));
vi.mock("../shell/WindowButtons", () => ({ WindowButtons: () => null }));

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  vi.stubEnv("VITE_NUVO_SYNC_SERVER", OWN);
  localStorage.clear();
  useAgreement.setState({ accepted: true });
  mocks.core = "ready";
  mocks.coreRequest.mockReset();
  syncStatus.setState({ status: null });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

const button = (text: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((node) => node.textContent === text || node.getAttribute("aria-label") === text)!;
const press = (text: string) => act(async () => button(text).click());
const inputs = () => [...document.querySelectorAll<HTMLInputElement>("input")];
const alert = () => document.querySelector('[role="alert"]')?.textContent;
const fill = (...values: string[]) =>
  act(() =>
    values.forEach((value, index) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(inputs()[index], value);
      inputs()[index].dispatchEvent(new Event("input", { bubbles: true }));
    }),
  );
const show = async (element: JSX.Element, first: SyncStatus) => {
  mocks.coreRequest.mockResolvedValueOnce(first);
  await act(async () => root.render(element));
};
const app = (
  <AccountStep>
    <main>the app</main>
  </AccountStep>
);

describe("the first step", () => {
  it("asks for a username and password before anything else and opens the app after", async () => {
    await show(app, status());
    expect(host.querySelector("main")).toBeNull();
    expect(useGateStore.getState().locked).toBe(true);
    expect(inputs()).toHaveLength(2);
    fill("anna", "a long password");
    mocks.coreRequest.mockResolvedValueOnce(status({ account: anna }));
    await press("settings.sync.sign_in");
    expect(mocks.coreRequest.mock.lastCall).toEqual(["PUT", "/v1/sync/account", { url: OWN, user: "anna", password: "a long password", create: false }]);
    expect(host.querySelector("main")).not.toBeNull();
    expect(useGateStore.getState().locked).toBe(false);
  });

  it("creates an account without a code and says when the username is taken", async () => {
    await show(app, status());
    await press("settings.sync.no_account");
    fill("anna", "a long password", "another password");
    expect(alert()).toBe("settings.sync.error.mismatch");
    expect(button("settings.sync.create").disabled).toBe(true);
    fill("anna", "a long password", "a long password");
    mocks.coreRequest.mockRejectedValueOnce(new CoreError(409, "SYNC_TAKEN"));
    await press("settings.sync.create");
    expect(alert()).toBe("settings.sync.error.taken");
    expect(inputs().map((input) => input.value)).toEqual(["anna", "a long password", "a long password"]);
    expect(button("ui.account.skip")).toBeUndefined();
  });

  it("lets people by when the server does not answer", async () => {
    await show(app, status());
    fill("anna", "a long password");
    mocks.coreRequest.mockRejectedValueOnce(new CoreError(409, "SYNC_UNREACHABLE"));
    await press("settings.sync.sign_in");
    await press("ui.account.skip");
    expect(host.querySelector("main")).not.toBeNull();
  });

  it("shows the app at once to whoever was signed in, and asks again after signing out", async () => {
    await show(app, status({ account: anna }));
    act(() => root.unmount());
    root = createRoot(host);
    syncStatus.setState({ status: null });
    mocks.core = "starting";
    act(() => root.render(app));
    expect(host.querySelector("main")).not.toBeNull();
    act(() => syncStatus.setState({ status: status() }));
    expect(host.querySelector("main")).toBeNull();
  });

  it("stays out of the way without a server of its own, and when the core failed", async () => {
    vi.stubEnv("VITE_NUVO_SYNC_SERVER", "");
    act(() => root.render(app));
    expect(host.querySelector("main")).not.toBeNull();
    vi.stubEnv("VITE_NUVO_SYNC_SERVER", OWN);
    mocks.core = "failed";
    act(() => root.render(<AccountStep key="own">{<main />}</AccountStep>));
    expect(host.querySelector("main")).not.toBeNull();
  });
});

describe("the account button", () => {
  it("writes the username beside the picture only where names are shown", async () => {
    act(() => syncStatus.setState({ status: status({ account: anna }) }));
    act(() => root.render(<AccountButton className="item" nameClass="name" />));
    expect(host.querySelector(".name")?.textContent).toBe("anna");
    act(() => syncStatus.setState({ status: status() }));
    expect(host.querySelector(".name")?.textContent).toBe("ui.account.title");
    act(() => root.render(<AccountButton className="item" />));
    expect(host.querySelector(".name")).toBeNull();
  });
});

describe("the account panel", () => {
  const close = vi.fn();
  const panel = <AccountPanel onClose={close} />;

  it("can request a manual sync after an error and disables the action during a sync", async () => {
    await show(panel, status({ account: anna, lastError: "failed" }));
    vi.useFakeTimers();
    try {
      await press("settings.sync.now");
    } finally {
      vi.useRealTimers();
    }
    expect(mocks.coreRequest).toHaveBeenCalledWith("POST", "/v1/sync/now");
    act(() => syncStatus.setState({ status: status({ account: anna, running: true }) }));
    expect(button("settings.sync.running").disabled).toBe(true);
  });

  it("shows neither the address nor the time of the last sync", async () => {
    await show(panel, status({ account: anna, lastSyncAt: 1 }));
    expect(host.textContent).toContain("anna");
    expect(host.textContent).not.toContain("music.example.com");
    expect(host.querySelector('[role="status"]')).toBeNull();
  });

  it("changes the username", async () => {
    await show(panel, status({ account: anna }));
    await press("ui.account.rename");
    expect(button("ui.account.save").disabled).toBe(true);
    fill("bob");
    mocks.coreRequest.mockRejectedValueOnce(new CoreError(409, "SYNC_TAKEN"));
    await press("ui.account.save");
    expect(alert()).toBe("settings.sync.error.taken");
    fill("annie");
    mocks.coreRequest.mockResolvedValueOnce(status({ account: { ...anna, user: "annie" } }));
    await press("ui.account.save");
    expect(mocks.coreRequest).toHaveBeenLastCalledWith("PUT", "/v1/sync/name", { user: "annie" });
    expect(host.textContent).toContain("annie");
    expect(inputs()).toHaveLength(0);
  });

  it("changes the password only when the new one is typed twice", async () => {
    await show(panel, status({ account: anna }));
    await press("ui.account.password");
    fill("a long password", "the next password", "the next");
    expect(button("ui.account.save").disabled).toBe(true);
    fill("a wrong password", "the next password", "the next password");
    mocks.coreRequest.mockRejectedValueOnce(new CoreError(409, "SYNC_WRONG_PASSWORD"));
    await press("ui.account.save");
    expect(alert()).toBe("ui.account.wrong_current");
    fill("a long password", "the next password", "the next password");
    mocks.coreRequest.mockResolvedValueOnce(undefined);
    await press("ui.account.save");
    expect(mocks.coreRequest).toHaveBeenLastCalledWith("PUT", "/v1/sync/password", { current: "a long password", password: "the next password" });
    expect(mocks.show).toHaveBeenCalledWith({ message: "ui.account.password_changed", variant: "checkmark" });
  });

  it("puts a picture up and takes it down", async () => {
    await show(panel, status({ account: anna }));
    const image = new Blob(["x"], { type: "image/webp" });
    mocks.pick.mockResolvedValue(image);
    mocks.square.mockResolvedValue(image);
    mocks.coreRequest.mockResolvedValueOnce(status({ account: { ...anna, avatar: "abc" } }));
    await press("ui.account.picture");
    expect(mocks.coreRequest).toHaveBeenLastCalledWith("PUT", "/v1/sync/avatar", image);
    expect(host.querySelector("img")!.getAttribute("src")).toBe("nuvo-core://local/v1/sync/avatar?v=abc");
    mocks.coreRequest.mockResolvedValueOnce(status({ account: anna }));
    await press("ui.account.remove_picture");
    expect(mocks.coreRequest).toHaveBeenLastCalledWith("DELETE", "/v1/sync/avatar");
    expect(host.querySelector("img")).toBeNull();
    mocks.square.mockRejectedValue(new Error("damaged"));
    await press("ui.account.picture");
    expect(alert()).toBe("settings.sync.error.picture");
  });

  it("asks to sign in again when the server put this device out", async () => {
    await show(panel, status({ account: anna, lastError: "signed_out" }));
    expect(host.textContent).toContain("settings.sync.state.signed_out");
    expect(button("ui.account.rename")).toBeUndefined();
    expect(inputs().map((input) => input.value)).toEqual(["anna", ""]);
  });

  it("asks for the address in a build without a server, or when the account is on another one", async () => {
    await show(panel, status({ account: { ...anna, url: "http://192.168.1.5:4747" }, lastError: "signed_out" }));
    expect(inputs()[0].value).toBe("http://192.168.1.5:4747");
    vi.stubEnv("VITE_NUVO_SYNC_SERVER", "");
    act(() => syncStatus.setState({ status: status() }));
    expect(inputs()).toHaveLength(3);
  });

  it("stops the music and signs out", async () => {
    await show(panel, status({ account: anna }));
    mocks.coreRequest.mockResolvedValueOnce(status());
    await press("settings.sync.sign_out");
    expect(mocks.pause).toHaveBeenCalled();
    expect(mocks.coreRequest).toHaveBeenLastCalledWith("DELETE", "/v1/sync/account");
    expect(close).toHaveBeenCalled();
  });
});

describe("listening and the administrator", () => {
  const panel = <AccountPanel onClose={() => undefined} />;

  it("asks once before anything is sent and keeps the answer", async () => {
    await show(app, status({ account: { ...anna, sharePlays: null } }));
    expect(document.body.textContent).toContain("ui.account.share_text");
    mocks.coreRequest.mockResolvedValueOnce(status({ account: anna }));
    await press("ui.account.share_no");
    expect(mocks.coreRequest.mock.lastCall).toEqual(["PUT", "/v1/sync/plays", { share: false }]);
    expect(syncStatus.getState().status?.account?.sharePlays).toBe(false);
  });

  it("turning it on in the menu asks the question first, turning it off does not", async () => {
    await show(
      <>
        {panel}
        {app}
      </>,
      status({ account: { ...anna, sharePlays: false } }),
    );
    act(() => syncStatus.setState({ status: status({ account: { ...anna, sharePlays: false } }) }));
    const toggle = () => document.querySelector<HTMLElement>('[role="switch"]')!;
    const calls = mocks.coreRequest.mock.calls.filter(([method]) => method === "PUT").length;
    await act(async () => toggle().click());
    expect(document.body.textContent).toContain("ui.account.share_text");
    expect(mocks.coreRequest.mock.calls.filter(([method]) => method === "PUT")).toHaveLength(calls);
    mocks.coreRequest.mockResolvedValueOnce(status({ account: { ...anna, sharePlays: true, sharePast: true } }));
    await press("ui.account.share_yes");
    expect(mocks.coreRequest.mock.lastCall).toEqual(["PUT", "/v1/sync/plays", { share: true }]);
    mocks.coreRequest.mockResolvedValueOnce(status({ account: { ...anna, sharePlays: false } }));
    await act(async () => toggle().click());
    expect(mocks.coreRequest.mock.lastCall).toEqual(["PUT", "/v1/sync/plays", { share: false }]);
  });

  it("the earlier history joins only with the answer that says so", async () => {
    await show(
      <>
        {panel}
        {app}
      </>,
      status({ account: { ...anna, sharePlays: null } }),
    );
    act(() => syncStatus.setState({ status: status({ account: { ...anna, sharePlays: null } }) }));
    mocks.coreRequest.mockResolvedValueOnce(status({ account: { ...anna, sharePlays: true, sharePast: true } }));
    await press("ui.account.share_yes_past");
    expect(mocks.coreRequest.mock.lastCall).toEqual(["PUT", "/v1/sync/plays", { share: true, past: true }]);
    act(() => syncStatus.setState({ status: status({ account: { ...anna, sharePlays: true, sharePast: false } }) }));
    expect([...host.querySelectorAll("button")].some((node) => node.textContent?.includes("past"))).toBe(false);
  });

  it("offers the admin window to the administrator only", async () => {
    await show(panel, status({ account: anna }));
    expect(button("ui.admin.title")).toBeUndefined();
    act(() => syncStatus.setState({ status: status({ account: { ...anna, admin: true } }) }));
    expect(button("ui.admin.title")).toBeDefined();
  });

  it("bans, lifts the ban and deletes only after a question", async () => {
    const user = {
      id: 7,
      name: "bob",
      records: 0,
      likes: 0,
      playlists: 0,
      plays: 0,
      listenedMs: 0,
      lastPlayAt: null,
      createdAt: 1,
      lastSeenAt: 5,
      bannedAt: null as number | null,
      admin: false,
    };
    const details = (bannedAt: number | null) => ({
      user: { ...user, bannedAt },
      weekPlays: 0,
      weekListenedMs: 0,
      recent: [],
      topTracks: [],
      topArtists: [],
      added: [],
      playlists: [],
    });
    const overview = { totalUsers: 1, totalRecords: 0, totalPlays: 0, totalListenedMs: 0, users: [user] };
    const answers: Record<string, unknown> = { "GET /v1/sync/admin": overview, "GET /v1/sync/admin/7": details(null) };
    const last = () => [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1)!;
    const click = (text: string) => act(async () => [...last().querySelectorAll("button")].find((node) => node.textContent?.includes(text))!.click());
    await show(app, status({ account: { ...anna, admin: true } }));
    mocks.coreRequest.mockImplementation(async (method: string, path: string) => answers[`${method} ${path}`]);
    const sent = () => mocks.coreRequest.mock.calls.filter(([method]) => method !== "GET");
    await act(async () => useAdminWindow.setState({ open: true }));
    await click("bob");
    answers["GET /v1/sync/admin/7"] = details(9);
    await click("ui.admin.ban");
    expect(sent()).toEqual([]);
    await click("ui.admin.ban");
    expect(sent()).toEqual([["PUT", "/v1/sync/admin/7/ban", { banned: true }]]);
    await act(async () => new Promise((resolve) => setTimeout(resolve, 400)));
    await click("ui.admin.unban");
    expect(sent().at(-1)).toEqual(["PUT", "/v1/sync/admin/7/ban", { banned: false }]);
    await click("ui.admin.delete");
    expect(last().textContent).toContain("ui.admin.delete_text");
    await click("ui.admin.delete");
    expect(sent().at(-1)).toEqual(["DELETE", "/v1/sync/admin/7"]);
    act(() => useAdminWindow.setState({ open: false }));
    mocks.coreRequest.mockReset();
  });

  it("opens the window without a password and shows what a user listened to", async () => {
    const user = { id: 7, name: "bob", records: 3, likes: 1, playlists: 1, plays: 2, listenedMs: 90_000, lastPlayAt: 5, createdAt: 1, lastSeenAt: 5 };
    await show(app, status({ account: { ...anna, admin: true } }));
    mocks.coreRequest.mockResolvedValueOnce({ totalUsers: 1, totalRecords: 3, totalPlays: 2, totalListenedMs: 90_000, users: [user] });
    await act(async () => useAdminWindow.setState({ open: true }));
    expect(mocks.coreRequest.mock.lastCall).toEqual(["GET", "/v1/sync/admin"]);
    mocks.coreRequest.mockResolvedValueOnce({
      user,
      weekPlays: 2,
      weekListenedMs: 90_000,
      recent: [{ track: "x", title: "Night Song", artist: "Somebody", startedAt: 5, playedMs: 40_000 }],
      topTracks: [],
      topArtists: [],
      added: [{ title: "Added Song", artist: "Other", playlist: "Road", at: 5 }],
      playlists: [],
    });
    const row = [...document.querySelectorAll<HTMLButtonElement>("button")].find((node) => node.textContent?.includes("bob"))!;
    await act(async () => row.click());
    expect(mocks.coreRequest.mock.lastCall).toEqual(["GET", "/v1/sync/admin/7"]);
    expect(document.body.textContent).toContain("Night Song");
    await press("ui.admin.tab_added");
    expect(document.body.textContent).toContain("Road");
    act(() => useAdminWindow.setState({ open: false }));
  });
});
