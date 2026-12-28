// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stateLine } from "../../../shell/island/stateLine";
import { radioSeed } from "../../../shell/queue/QueuePanel";
import { dotLevel, layDots } from "./eye";
import { stylesFromTags, waveTuning } from "../../../ports/recs";
import { WaveOptions } from "./WaveOptions";
import { WaveHero } from "./WaveHero";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  startWave: vi.fn(),
  toggle: vi.fn(),
  player: { playbackContext: null as string | null, status: "idle" },
}));
vi.mock("../../../ports/recs", async (original) => ({
  ...(await original<object>()),
  startWave: mocks.startWave,
  waveTaste: async () => [{ name: "History Artist", weight: 1, genres: ["rock"] }],
}));
vi.mock("../../../ports/player", async (original) => ({
  ...(await original<object>()),
  playerEngine: { togglePlayPause: mocks.toggle },
  usePlayerStore: (select: (state: typeof mocks.player) => unknown) => select(mocks.player),
}));
vi.mock("../../../ports/i18n", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("../../../ports/homeShelves", () => ({ genreSongs: async () => [], shuffled: (x: unknown) => x }));
vi.mock("../../../ports/search", async (original) => ({
  ...(await original<object>()),
  useSearchArtists: () => ({ artists: [], hasLoaded: false, loading: false }),
}));
vi.mock("./WaveEye", () => ({ WaveEye: () => null }));

let root: Root;
let host: HTMLDivElement;
const show = () => act(() => root.render(<WaveHero />));
const button = (text: string) => [...host.querySelectorAll("button")].find((item) => item.textContent === text)!;
const press = (text: string) => act(async () => button(text).click());

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  mocks.startWave.mockResolvedValue(true);
  mocks.player = { playbackContext: null, status: "idle" };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("the wave on Home", () => {
  it("starts with no artist suggestions and saves only names chosen by the listener", async () => {
    const listen = vi.fn();
    await act(async () => root.render(<WaveOptions mode="mine" listen={listen} close={() => {}} />));
    const panel = document.querySelector('[role="dialog"]')!;
    expect(document.activeElement).toBe(panel);
    expect(panel.textContent).not.toContain("History Artist");
    const input = panel.querySelector<HTMLInputElement>('input[aria-label="ui.waveOptions.find"]')!;
    const type = (value: string) =>
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    type("hist");
    expect(panel.textContent).toContain("History Artist");
    type("Nova");
    act(() => input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    expect(input.value).toBe("");
    expect(panel.textContent).not.toContain("History Artist");
    const play = [...panel.querySelectorAll("button")].find((item) => item.textContent === "ui.home.wave.play")!;
    act(() => play.click());
    expect(listen).toHaveBeenCalledOnce();
    expect(JSON.parse(localStorage.getItem("nuvo.wave.tuning")!).artists).toEqual(["Nova"]);
  });
  it("keeps a style in the listener's own words, and a style from the menu puts it away and plays at once", async () => {
    await act(async () => root.render(<WaveOptions mode="mine" listen={() => {}} close={() => {}} />));
    const panel = document.querySelector('[role="dialog"]')!;
    const input = panel.querySelector<HTMLInputElement>('input[aria-label="ui.waveOptions.own"]')!;
    const pressed = (text: string) => [...panel.querySelectorAll("button")].find((item) => item.textContent?.includes(text))!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, " old jazz ");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => pressed("ui.home.wave.play").click());
    expect(waveTuning()).toEqual({ artists: [], own: "old jazz" });
    expect(pressed("rock")).toBeUndefined();
    act(() => root.render(null));
    show();
    const open = () => act(async () => host.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]')!.click());
    const item = (text: string) => [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find((node) => node.textContent?.includes(text))!;
    await open();
    await act(async () => item("rock").click());
    expect(mocks.startWave).toHaveBeenCalledWith("mine");
    expect(waveTuning()).toEqual({ artists: ["History Artist"], style: "rock" });
  });
  it("normalizes artist tags and ignores unrelated fragments", () => {
    expect(stylesFromTags(["hip-hop", '"cloud rap" trap', "HipHop", "popular"])).toEqual(["cloud-rap", "hip-hop", "trap"]);
  });
  it("uses the mode selected in settings without tabs over the wave", async () => {
    localStorage.setItem("nuvo.wave.mode", "new");
    show();
    expect(host.querySelector('[role="radio"]')).toBeNull();
    await press("ui.home.wave.play");
    expect(mocks.startWave).toHaveBeenLastCalledWith("new");
  });
  it("pauses the running wave", async () => {
    mocks.player = { playbackContext: "wave:mine", status: "playing" };
    show();
    await press("ui.home.wave.pause");
    expect(mocks.toggle).toHaveBeenCalledOnce();
  });

  it("says what to do when there is nothing to go by, and when it failed", async () => {
    mocks.startWave.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error("no core"));
    show();
    await press("ui.home.wave.play");
    expect(host.textContent).toContain("ui.home.wave.nothing_yet");
    await press("ui.home.wave.play");
    expect(host.textContent).toContain("ui.home.wave.failed");
  });

  it("names the station in the player and the queue", () => {
    const input = { offline: false, sleepRemainingMs: null, queueTitles: ["A", "B"], currentIndex: 1, autoplayFrom: 1 };
    expect(stateLine({ ...input, playbackContext: "wave:new" })).toEqual({ kind: "wave", mode: "new" });
    expect(radioSeed([{ title: "A" }, { title: "B" }], "wave:new", 1)).toBeNull();
  });
});

describe("the halftone eye", () => {
  it("keeps every dot between 0 and 1 and leaves the words readable", () => {
    for (const [width, height] of [
      [380, 404],
      [1200, 336],
    ]) {
      const dots = layDots(width, height);
      expect(dots.count).toBeGreaterThan(1500);
      for (let index = 0; index < dots.count; index += 7) {
        for (const morph of [0, 0.5, 1]) {
          const level = dotLevel(dots.r[index], dots.a[index], { time: 3, morph, beat: 1, mid: 1, high: 1, kick: 1 });
          expect(level).toBeGreaterThanOrEqual(0);
          expect(level).toBeLessThanOrEqual(1);
        }
      }
    }
    const wide = layDots(1200, 336);
    expect(wide.fade[0]).toBe(0);
    for (let i = 0; i < wide.count; i++) {
      if (wide.y[i] < 5 || wide.y[i] > 331 || wide.x[i] > 1195) expect(wide.fade[i]).toBe(0);
    }
    expect(Math.max(...wide.fade)).toBe(1);
  });
});
