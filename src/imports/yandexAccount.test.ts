import { describe, expect, it, vi } from "vitest";
import { createAccountRead } from "./accounts";
import { ImportError, MAX_ROWS } from "./types";
import { readYandex } from "./yandexAccount";

const signal = () => new AbortController().signal;
const song = (id: number | string) => ({ id, title: `Song ${id}`, artists: [{ name: "Mira Holt" }], albums: [{ title: "Road" }], durationMs: 1000 });

/** Answers as the web page's API does; a function is asked with the parameters, a text is a refusal. */
function reading(answers: Record<string, unknown>) {
  const calls: { path: string; params: Record<string, string> }[] = [];
  const all: Record<string, unknown> = { tracks: ({ trackIds }: Record<string, string>) => trackIds.split(",").map(song), ...answers };
  const accountCall = vi.fn(async (_service: string, call: { path: string; params: Record<string, string> }) => {
    calls.push(call);
    const found = all[call.path] ?? "http:404";
    const value = typeof found === "function" ? found(call.params) : found;
    return typeof value === "string" ? { ok: false as const, error: value } : { ok: true as const, value };
  });
  return { read: createAccountRead({ accountCall }, "yandex", async () => {}), calls };
}

const account = {
  "account/about": { uid: 7, login: "mira", publicName: "Mira" },
  "users/7/playlists/list": [
    { uid: 7, kind: 3, title: "Мне нравится", trackCount: 3 },
    { uid: 7, kind: 1001, title: " Road ", trackCount: 1 },
    { uid: 7, kind: 1002, title: "Empty", trackCount: 0 },
  ],
  "users/7/likes/playlists": [
    { playlist: { uid: 55, kind: 12, title: "Hits", trackCount: 2 } },
    { playlist: { uid: 7, kind: 1001, title: "Road", trackCount: 1 } },
    {},
  ],
  "users/7/playlists/3": { tracks: [{ id: 12 }, { id: "9f-ab", track: song("own") }, { id: 11 }] },
};

describe("a signed-in Yandex Music", () => {
  it("lists the likes, own playlists and the liked ones once, without empty ones", async () => {
    const library = await readYandex(reading(account).read, signal());
    expect(library).toMatchObject({ service: "yandex", name: "Mira" });
    expect(library.lists.map((list) => [list.id, list.title, list.count])).toEqual([
      ["likes", "", 3],
      ["7_1001", "Road", 1],
      ["55_12", "Hits", 2],
    ]);
  });

  it("reads the likes in their order, asking for the songs that came as numbers", async () => {
    const { read, calls } = reading(account);
    const library = await readYandex(read, signal());
    const likes = await library.lists[0].read(signal(), () => {});
    expect(likes).toMatchObject({ source: "yandex-music", likesOf: "Mira" });
    expect(likes.rows.map((row) => row.title)).toEqual(["Song 12", "Song own", "Song 11"]);
    expect(likes.rows[0]).toEqual({ title: "Song 12", artists: ["Mira Holt"], album: "Road", durationMs: 1000 });
    expect(calls.at(-1)).toEqual({ path: "tracks", params: { trackIds: "12,11" } });
  });

  it("asks a hundred at a time, and keeps what it has when the service falls silent", async () => {
    const tracks = Array.from({ length: 250 }, (_, index) => ({ id: index + 1 }));
    let asked = 0;
    const { read } = reading({
      ...account,
      "users/7/playlists/3": { tracks },
      tracks: ({ trackIds }: Record<string, string>) => (++asked > 2 ? "http:400" : trackIds.split(",").map(song)),
    });
    const library = await readYandex(read, signal());
    const likes = await library.lists[0].read(signal(), () => {});
    expect(likes.rows).toHaveLength(200);
    expect(likes.notice).toEqual({ kind: "cut", kept: 200 });
  });

  it("says when a list is longer than one import holds", async () => {
    const tracks = Array.from({ length: MAX_ROWS + 5 }, (_, index) => ({ id: index + 1 }));
    const library = await readYandex(reading({ ...account, "users/7/playlists/3": { tracks } }).read, signal());
    const likes = await library.lists[0].read(signal(), () => {});
    expect(likes.rows).toHaveLength(MAX_ROWS);
    expect(likes.notice).toEqual({ kind: "capped", kept: MAX_ROWS });
  });

  it("offers the likes to someone who is refused the playlists", async () => {
    const library = await readYandex(reading({ "account/about": { uid: 7 }, "users/7/playlists/list": "http:403" }).read, signal());
    expect(library.lists.map((list) => list.id)).toEqual(["likes"]);
  });

  it("names a closed region and an ended sign-in", async () => {
    await expect(readYandex(reading({ ...account, "users/7/playlists/list": "http:451" }).read, signal())).rejects.toEqual(new ImportError("region_blocked"));
    await expect(readYandex(reading({ "account/about": {} }).read, signal())).rejects.toEqual(new ImportError("account_expired"));
  });
});
