// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({ save: vi.fn(), chosen: [] as unknown[] | null, sync: { account: null } as object | null }));
vi.mock("../ports/favorites", () => ({ saveFavorites: mocks.save, useFavorites: () => mocks.chosen }));
vi.mock("../ports/sync", () => ({ useSync: () => mocks.sync }));
vi.mock("../ports/i18n", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("./TastePicker", () => ({
  TastePicker: ({ start, artists, least }: { start(picks: unknown[]): Promise<boolean>; artists: boolean; least: number }) => (
    <button data-pick={`${artists}:${least}`} onClick={() => void start([{ kind: "artist", id: "a", title: "A" }])}>
      pick
    </button>
  ),
}));

const KEY = "nuvo.taste.asked.1";
let root: Root;
let host: HTMLDivElement;

/** A fresh copy of the module is a new launch of the app. */
async function launch(ready = true) {
  vi.resetModules();
  const { TasteAsk } = await import("./TasteAsk");
  await act(async () => root.render(<TasteAsk ready={ready} />));
}
const shown = () => document.querySelector("[data-pick]");
const press = async (text: string) => act(async () => [...document.querySelectorAll("button")].find((item) => item.textContent === text)!.click());

beforeEach(() => {
  localStorage.clear();
  mocks.save.mockReset().mockResolvedValue(true);
  mocks.chosen = [];
  mocks.sync = { account: null };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("TasteAsk", () => {
  it("asks for three artists and never again once they are saved", async () => {
    await launch();
    expect(shown()?.getAttribute("data-pick")).toBe("true:3");
    await press("pick");
    expect(mocks.save).toHaveBeenCalledOnce();
    expect(localStorage.getItem(KEY)).toBe("3");
  });

  it("does not ask when another device of the account has chosen, nor before the first meeting with it", async () => {
    mocks.chosen = [{ id: "a", title: "A", cover: "" }];
    await launch();
    expect(shown()).toBeNull();
    act(() => root.unmount());
    root = createRoot(host);
    mocks.chosen = [];
    mocks.sync = { account: {}, lastSyncAt: null, lastError: null };
    await launch();
    expect(shown()).toBeNull();
  });

  it("asks again when the picks could not be saved", async () => {
    mocks.save.mockResolvedValue(false);
    await launch();
    await press("pick");
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(shown()).not.toBeNull();
  });

  it("waits for its turn, counts refusals and stops after the third", async () => {
    await launch(false);
    expect(shown()).toBeNull();
    localStorage.setItem(KEY, "1");
    act(() => root.unmount());
    root = createRoot(host);
    await launch();
    await press("ui.taste_ask.later");
    expect(localStorage.getItem(KEY)).toBe("2");
    localStorage.setItem(KEY, "3");
    act(() => root.unmount());
    document.querySelectorAll("[data-pick]").forEach((node) => node.closest("[role=dialog]")?.remove());
    root = createRoot(host);
    await launch();
    expect(shown()).toBeNull();
  });
});
