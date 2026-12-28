// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountHost, CALL_TIMEOUT_MS, POLL_MS, QUIET_MS, type AccountPage } from "./host";
import { onServicePage } from "./pages";

function fakePage(patch: Partial<AccountPage> = {}) {
  const closed: (() => void)[] = [];
  return {
    kept: vi.fn(async () => false),
    address: vi.fn(() => "https://vk.com/feed"),
    signedIn: vi.fn(async () => false),
    call: vi.fn(async () => ({ ok: true as const, value: 1 })),
    show: vi.fn(),
    hide: vi.fn(),
    destroy: vi.fn(() => closed.splice(0).forEach((listener) => listener())),
    onClosed: vi.fn((listener: () => void) => void closed.push(listener)),
    ...patch,
  };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("AccountHost", () => {
  it("shows no window while the last sign-in holds", async () => {
    const page = fakePage({ kept: vi.fn(async () => true), signedIn: vi.fn(async () => true) });
    const host = new AccountHost(() => page, vi.fn());
    await expect(host.open("vk")).resolves.toBe("signed-in");
    expect(page.show).not.toHaveBeenCalled();
    expect(await host.call("vk", { path: "users.get", params: {} })).toEqual({ ok: true, value: 1 });
  });

  it("shows the page at once to someone new, and hides it when the sign-in is done", async () => {
    const signedIn = vi.fn(async () => false);
    const page = fakePage({ signedIn });
    const host = new AccountHost(() => page, vi.fn());
    const opened = host.open("vk");
    await vi.advanceTimersByTimeAsync(1);
    expect(page.show).toHaveBeenCalledOnce();
    signedIn.mockResolvedValue(true);
    await vi.advanceTimersByTimeAsync(POLL_MS);
    await expect(opened).resolves.toBe("signed-in");
    expect(page.hide).toHaveBeenCalled();
  });

  it("shows the page when a kept sign-in turned out to be over", async () => {
    const page = fakePage({ kept: vi.fn(async () => true) });
    const host = new AccountHost(() => page, vi.fn());
    void host.open("vk");
    await vi.advanceTimersByTimeAsync(QUIET_MS - POLL_MS);
    expect(page.show).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(POLL_MS * 2);
    expect(page.show).toHaveBeenCalledOnce();
  });

  it("answers closed when the user shuts the window, and the next try opens a new one", async () => {
    const pages = [fakePage(), fakePage()];
    const open = vi.fn(() => pages[open.mock.calls.length - 1]);
    const host = new AccountHost(open, vi.fn());
    const first = host.open("vk");
    await vi.advanceTimersByTimeAsync(1);
    pages[0].destroy();
    await vi.advanceTimersByTimeAsync(POLL_MS);
    await expect(first).resolves.toBe("closed");
    void host.open("vk");
    expect(open).toHaveBeenCalledTimes(2);
  });

  it("runs nothing on a page the sign-in led to", async () => {
    const page = fakePage({ address: vi.fn(() => "https://accounts.google.com/") });
    const host = new AccountHost(() => page, vi.fn());
    void host.open("vk");
    await vi.advanceTimersByTimeAsync(POLL_MS * 3);
    expect(page.signedIn).not.toHaveBeenCalled();
    expect(await host.call("vk", { path: "users.get", params: {} })).toEqual({ ok: false, error: "signed-out" });
    expect(page.call).not.toHaveBeenCalled();
  });

  it("gives up on a page that never answers", async () => {
    const page = fakePage({ signedIn: vi.fn(async () => true), call: vi.fn(() => new Promise<never>(() => {})) });
    const host = new AccountHost(() => page, vi.fn());
    await host.open("vk");
    const answer = host.call("vk", { path: "users.get", params: {} });
    await vi.advanceTimersByTimeAsync(CALL_TIMEOUT_MS);
    await expect(answer).resolves.toEqual({ ok: false, error: "timeout" });
  });

  it("signing out closes the page and drops what it kept", async () => {
    const page = fakePage({ signedIn: vi.fn(async () => true) });
    const clear = vi.fn(async () => {});
    const host = new AccountHost(() => page, clear);
    await host.open("vk");
    await host.forget("vk");
    expect(page.destroy).toHaveBeenCalled();
    expect(clear).toHaveBeenCalledWith("vk");
  });
});

it("a service's page is one of its own https addresses", () => {
  for (const good of ["https://vk.com/", "https://m.vk.ru/audio", "https://vk.ru/feed"]) expect(onServicePage("vk", good)).toBe(true);
  for (const bad of ["http://vk.com/", "https://vk.com.example.org/", "https://id.vk.com/auth", "https://notvk.com/", "", "about:blank"])
    expect(onServicePage("vk", bad)).toBe(false);
  expect(onServicePage("soundcloud", "https://m.soundcloud.com/you")).toBe(true);
  expect(onServicePage("soundcloud", "https://secure.soundcloud.com/web-auth")).toBe(false);
});
