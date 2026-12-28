import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { advance, createHarness, flush, track, y } from "./test/harness";
import { isStation, waveMode } from "./types";
import { createWave, FILL_WAIT_MS, WAVE_BATCH } from "./wave";

const list = (...letters: string[]) => letters.map((letter) => ({ ...track(y(letter)), reason: { kind: "new" as const } }));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("the wave in the engine", () => {
  it("is a station that starts with its first batch and asks for the next one before the last song", async () => {
    const h = createHarness();
    h.continuation.answers = [list("a", "b", "c"), list("d", "a")];
    expect(await h.engine.startWave("mine")).toBe(true);
    const view = h.engine.getView();
    expect(view.context).toBe("wave:mine");
    expect(view.current?.track.id).toBe(y("a"));
    expect(view.current?.reason).toEqual({ kind: "new" });
    expect(view.current?.track).not.toHaveProperty("reason");
    expect(h.continuation.requests[0]).toMatchObject({ context: "wave:mine", seeds: [], recent: [], limit: WAVE_BATCH });

    h.engine.next();
    await advance(500);
    expect(h.continuation.requests[1]).toMatchObject({ context: "wave:mine", recent: [y("a"), y("b"), y("c")] });
    expect(h.engine.getView().entries.map((entry) => entry.track.id)).toEqual([y("a"), y("b"), y("c"), y("d"), y("a")]);
  });

  it("starts with repeat off, or the first song would never end", async () => {
    const h = createHarness();
    h.engine.setRepeat("one");
    h.continuation.answers = [list("a", "b")];
    await h.engine.startWave("new");
    expect(h.engine.getView().repeat).toBe("off");
  });

  it("leaves the player alone when there is nothing to play", async () => {
    const h = createHarness();
    h.engine.playList([track(y("z"))], { context: "album:x" });
    await flush();
    h.continuation.answers = [[]];
    expect(await h.engine.startWave("new")).toBe(false);
    expect(h.engine.getView().context).toBe("album:x");
  });

  it("gives way to a song started while the first batch was on its way", async () => {
    const h = createHarness();
    h.continuation.answers = [list("a", "b")];
    const started = h.engine.startWave("mine");
    h.engine.playList([track(y("z"))], { context: "album:x" });
    await started;
    expect(h.engine.getView().context).toBe("album:x");
  });

  it("knows its two contexts only", () => {
    expect([waveMode("wave:mine"), waveMode("wave:new"), waveMode("wave:jazz"), waveMode("radio:mine"), waveMode(null)]).toEqual([
      "mine",
      "new",
      null,
      null,
      null,
    ]);
    expect([isStation("wave:new"), isStation("wave:jazz")]).toEqual([true, false]);
  });
});

describe("the wave's songs", () => {
  const snapshot = (id: string) => ({ id, title: id, artists: [{ id: "x", name: "X" }], durationMs: 1000 });
  const answer = (ids: string[], unheard: number, seeds: string[]) =>
    Response.json({ items: ids.map((id) => ({ track: snapshot(y(id)), reason: { kind: "new" } })), unheard, seeds });
  const request = (context: string) => ({ context, seeds: [], recent: [], sessionId: "s", limit: 2 });

  it("asks once when plenty of unheard songs are left", async () => {
    const core = vi.fn(async () => answer(["a", "b"], 50, ["seed"]));
    const warm = vi.fn(async () => undefined);
    const songs = await createWave("http://core", core, warm)(request("wave:new"));
    expect(songs.map((song) => song.id)).toEqual([y("a"), y("b")]);
    expect(songs[0].reason).toEqual({ kind: "new" });
    expect(core).toHaveBeenCalledTimes(1);
    expect(JSON.parse((core.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)).toMatchObject({ mode: "new", sessionId: "s", limit: 2 });
    expect(warm).not.toHaveBeenCalled();
  });

  it("looks up neighbours and asks again when nothing unheard is left", async () => {
    const answers = [answer([], 0, ["seed"]), answer(["a", "b"], 30, [])];
    const warm = vi.fn(async (_seeds: readonly string[], onStored: () => void) => onStored());
    const songs = await createWave("http://core", async () => answers.shift()!, warm)(request("wave:new"));
    expect(warm).toHaveBeenCalledWith(["seed"], expect.any(Function));
    expect(songs).toHaveLength(2);
  });

  it("does not make the listener wait for the lookup while there are loved songs to play", async () => {
    const warm = vi.fn(() => new Promise<void>(() => {}));
    const songs = await createWave("http://core", async () => answer(["a"], 0, ["seed"]), warm)(request("wave:mine"));
    expect(songs).toHaveLength(1);
    expect(warm).toHaveBeenCalledTimes(1);
  });

  it("gives up on a hung lookup", async () => {
    const songs = createWave(
      "http://core",
      async () => answer(["a"], 1, ["seed"]),
      () => new Promise<void>(() => {}),
    )(request("wave:new"));
    await vi.advanceTimersByTimeAsync(FILL_WAIT_MS);
    expect(await songs).toHaveLength(1);
  });
});
