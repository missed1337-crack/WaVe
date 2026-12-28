import { describe, expect, it, vi } from "vitest";
import { createAccountRead, type AccountShell } from "./accounts";
import { ImportError } from "./types";
import { readVk, vkRow } from "./vk";

const signal = () => new AbortController().signal;
const audio = (id: number) => ({ id, owner_id: 7, artist: "Mira Holt", title: `Song ${id}`, duration: 200 });
type Call = { path: string; params: Record<string, string> };

function vk(answer: (call: Call) => unknown) {
  const calls: Call[] = [];
  const accountCall = vi.fn(async (_service: string, call: Call) => {
    calls.push(call);
    const value = answer(call);
    return typeof value === "string" ? { ok: false as const, error: value } : { ok: true as const, value };
  }) as unknown as AccountShell["accountCall"];
  return { calls, read: createAccountRead({ accountCall }, "vk", async () => {}) };
}

const music = [1, 2, 3, 4, 5].map(audio);
function library(playlists: unknown[], playlistAnswer: (call: Call) => unknown) {
  return vk((call) => {
    if (call.path === "users.get") return [{ id: 7, first_name: "Mira", last_name: "Holt" }];
    if (call.path === "audio.getPlaylists") return { count: playlists.length, items: playlists };
    if (call.params.playlist_id) return playlistAnswer(call);
    const at = Number(call.params.offset);
    return { count: music.length, items: music.slice(at, at + Math.min(2, Number(call.params.count))) };
  });
}

describe("VK rows", () => {
  it("take the named artists, the version and the plain text", () => {
    expect(
      vkRow({
        ...audio(1),
        title: "Rock &amp; Roll",
        subtitle: "Live",
        main_artists: [{ name: "Mira Holt" }],
        featured_artists: [{ name: "Tomas Vey" }],
        album: { title: "Harbour" },
      }),
    ).toEqual({ title: "Rock & Roll (Live)", artists: ["Mira Holt", "Tomas Vey"], album: "Harbour", durationMs: 200_000 });
    expect(vkRow({ ...audio(1), artist: "Mira Holt, Tomas Vey feat. Ana" })?.artists).toEqual(["Mira Holt, Tomas Vey feat. Ana", "Mira Holt", "Tomas Vey", "Ana"]);
    expect(vkRow({ ...audio(1), title: " " })).toBeNull();
  });
});

describe("readVk", () => {
  it("offers My music first, then the playlists that have songs", async () => {
    const { read } = library([{ id: 3, owner_id: 7, title: "Road", count: 2 }, { id: 4, owner_id: 7, title: "Empty", count: 0 }], () => ({}));
    const found = await readVk(read, signal());
    expect(found.name).toBe("Mira Holt");
    expect(found.lists.map(({ id, kind, title, count }) => [id, kind, title, count])).toEqual([
      ["likes", "likes", "", 5],
      ["7_3", "playlist", "Road", 2],
    ]);
  });

  it("reads My music to the end when pages come short, without repeats", async () => {
    const { read } = library([], () => ({}));
    const progress = vi.fn();
    const listing = await (await readVk(read, signal())).lists[0].read(signal(), progress);
    expect(listing).toMatchObject({ source: "vk", likesOf: "Mira Holt" });
    expect(listing.rows.map((row) => row.title)).toEqual(["Song 1", "Song 2", "Song 3", "Song 4", "Song 5"]);
    expect(progress).toHaveBeenLastCalledWith(5);
  });

  it("falls back to a playlist's first owner", async () => {
    const taken = { id: 3, owner_id: 7, title: "Road", count: 1, original: { playlist_id: 30, owner_id: 70, access_key: "k" } };
    const { read, calls } = library([taken], (call) => (call.params.owner_id === "70" ? { count: 1, items: [audio(9)] } : "vk:201"));
    const listing = await (await readVk(read, signal())).lists[1].read(signal(), () => {});
    expect(listing).toMatchObject({ label: "Road", rows: [{ title: "Song 9" }] });
    expect(calls.at(-1)?.params).toMatchObject({ owner_id: "70", playlist_id: "30", access_key: "k" });
  });

  it("never takes the whole music page for a playlist", async () => {
    const { read } = library([{ id: 3, owner_id: 7, title: "Road", count: 2 }], () => ({ count: 5, items: music }));
    await expect((await readVk(read, signal())).lists[1].read(signal(), () => {})).rejects.toEqual(new ImportError("source_changed"));
  });

  it("keeps what was read when VK stops part way", async () => {
    let broken = false;
    const { read } = vk((call) => {
      if (call.path === "users.get") return [{ id: 7, first_name: "Mira" }];
      if (call.path === "audio.getPlaylists") return { count: 0, items: [] };
      if (broken && Number(call.params.offset) > 0) return "vk:9";
      return { count: 5, items: music.slice(0, 2) };
    });
    const [likes] = (await readVk(read, signal())).lists;
    broken = true;
    expect(await likes.read(signal(), () => {})).toMatchObject({ notice: { kind: "cut", kept: 2 } });
  });
});

describe("createAccountRead", () => {
  it("waits and repeats when VK says there were too many calls", async () => {
    let tries = 0;
    const { read } = vk(() => (++tries < 3 ? "vk:6" : { ok: 1 }));
    expect(await read("audio.get", {}, signal())).toEqual({ ok: 1 });
  });

  it("names the refusals the user can act on, and shows the number of the others", async () => {
    const refused = (error: string) => vk(() => error).read("audio.get", {}, signal());
    await expect(refused("signed-out")).rejects.toMatchObject({ code: "account_expired" });
    await expect(refused("vk:14")).rejects.toMatchObject({ code: "account_captcha" });
    await expect(refused("network")).rejects.toMatchObject({ code: "network" });
    await expect(refused("vk:28")).rejects.toMatchObject({ code: "account_refused", detail: "vk:28" });
  });
});
