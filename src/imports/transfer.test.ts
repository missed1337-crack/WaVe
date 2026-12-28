import { describe, expect, it, vi } from "vitest";
import type { AccountList, AccountShell } from "./accounts";
import { FakeDaemon, summary } from "./fixtures/fakeDaemon";
import { createTransfer, moveLists } from "./transfer";
import { ImportError, type ImportTarget, type Listing } from "./types";

const signal = () => new AbortController().signal;
const set = (id: number, extra = {}) => ({ id, kind: "playlist", title: `Set ${id}`, track_count: 2, ...extra });

function shellWith(answers: Record<string, unknown>, patch: Partial<AccountShell> = {}) {
  const calls: { path: string; params: Record<string, string> }[] = [];
  const shell: AccountShell = {
    accountOpen: vi.fn(async () => "signed-in" as const),
    accountCall: vi.fn(async (_service, call) => {
      calls.push(call);
      const key = call.params.offset ? `${call.path}?${call.params.offset}` : call.path;
      return key in answers ? { ok: true as const, value: answers[key] } : { ok: false as const, error: "http:404" };
    }),
    accountClose: vi.fn(async () => {}),
    accountForget: vi.fn(async () => {}),
    ...patch,
  };
  return { shell, calls };
}

describe("a signed-in SoundCloud", () => {
  it("lists likes, own and liked playlists, and reads them through the daemon", async () => {
    const { shell, calls } = shellWith({
      me: { id: 9, username: "Night Owl", likes_count: 3 },
      "users/9/playlists/liked_and_owned": {
        collection: [{ type: "playlist", playlist: set(1) }, { type: "playlist-like", playlist: set(2, { artwork_url: "https://i1.sndcdn.com/a.jpg" }) }, { type: "system" }],
        next_href: null,
      },
      "users/9/track_likes": { collection: [{ track: { id: 11 } }, { track: { id: 12 } }], next_href: "https://api-v2.soundcloud.com/users/9/track_likes?offset=x%2C2&limit=100&client_id=other" },
      "users/9/track_likes?x,2": { collection: [{ track: { id: 13 } }], next_href: null },
      "playlists/2": { id: 2, tracks: [{ id: 21 }, { id: 22 }] },
    });
    const daemon = new FakeDaemon();
    const onSignedIn = vi.fn();
    const library = await createTransfer(daemon, shell, async () => {}).signIn!("soundcloud", signal(), onSignedIn);
    expect(onSignedIn).toHaveBeenCalledOnce();
    expect(library?.lists.map((list) => [list.id, list.count])).toEqual([
      ["likes", 3],
      ["1", 2],
      ["2", 2],
    ]);
    const likes = await library!.lists[0].read(signal(), () => {});
    expect(likes).toMatchObject({ source: "soundcloud", likesOf: "Night Owl" });
    expect(likes.rows.map((row) => row.title)).toEqual(["Song 11", "Song 12", "Song 13"]);
    expect(calls.at(-1)?.params).toEqual({ offset: "x,2", limit: "100" });
    const liked = await library!.lists[2].read(signal(), () => {});
    expect(liked).toMatchObject({ label: "Set 2" });
    expect(daemon.soundcloudRecords.at(-1)).toEqual({ records: [{ id: 21 }, { id: 22 }], artwork: "https://i1.sndcdn.com/a.jpg" });
  });

  it("falls back to the two public lists when the joined one is refused", async () => {
    const { shell } = shellWith({
      me: { id: 9 },
      "users/9/playlists_without_albums": { collection: [set(1)], next_href: null },
      "users/9/playlist_likes": { collection: [{ playlist: set(2) }, { playlist: set(1) }], next_href: null },
    });
    const library = await createTransfer(new FakeDaemon(), shell, async () => {}).signIn!("soundcloud", signal(), () => {});
    expect(library?.lists.map((list) => list.id)).toEqual(["likes", "1", "2"]);
  });

  it("a shut window is no error, and a cancel shuts the window", async () => {
    const closed = shellWith({}, { accountOpen: vi.fn(async () => "closed" as const) });
    expect(await createTransfer(new FakeDaemon(), closed.shell).signIn!("vk", signal(), () => {})).toBeNull();
    const controller = new AbortController();
    const waiting = shellWith({}, { accountOpen: vi.fn(() => new Promise<never>(() => {})) });
    void createTransfer(new FakeDaemon(), waiting.shell).signIn!("vk", controller.signal, () => {});
    controller.abort();
    expect(waiting.shell.accountClose).toHaveBeenCalledWith("vk");
  });

  it("without a shell there is only the public profile", () => {
    expect(createTransfer(new FakeDaemon(), undefined).signIn).toBeNull();
  });
});

it("a public profile is read by the daemon alone", async () => {
  const daemon = new FakeDaemon();
  daemon.profile = {
    name: "Night Owl",
    likesUrl: "https://soundcloud.com/nightowl/likes",
    likes: 1,
    lists: [{ url: "https://soundcloud.com/nightowl/sets/a", title: "A", count: 0 }],
  };
  daemon.soundcloud.set("https://soundcloud.com/nightowl/likes", { source: "soundcloud", label: "Night Owl", likesOf: "Night Owl", rows: [{ title: "a", artists: [] }] });
  const transfer = createTransfer(daemon, undefined);
  const library = await transfer.profile(" nightowl ", signal());
  expect(library.lists.map((list) => list.id)).toEqual(["likes"]);
  expect((await library.lists[0].read(signal(), () => {})).rows).toHaveLength(1);
  await expect(transfer.profile(" ", signal())).rejects.toEqual(new ImportError("missing_name"));
});

describe("moveLists", () => {
  const list = (id: string, read: () => Promise<Listing>): AccountList => ({ id, kind: id === "likes" ? "likes" : "playlist", title: id, read });
  const listing = (label: string): Listing => ({ source: "vk", label, rows: [{ title: "a", artists: [] }] });
  const post = () => vi.fn(async (sent: Listing) => [summary(sent.label)]);

  it("sends each list to its own place and goes on after one that fails", async () => {
    const send = post();
    const gone = list("b", async () => Promise.reject(new ImportError("gone")));
    const target = (of: AccountList): ImportTarget | undefined => (of.kind === "likes" ? { kind: "liked" } : undefined);
    const result = await moveLists([list("likes", async () => listing("likes")), gone, list("c", async () => listing("c"))], target, send, signal(), () => {});
    expect(send.mock.calls).toEqual([
      [listing("likes"), { kind: "liked" }],
      [listing("c"), undefined],
    ]);
    expect(result.summaries.map((s) => s.id)).toEqual(["likes", "c"]);
    expect(result.failed).toEqual([{ list: gone, error: new ImportError("gone") }]);
  });

  it("stops at an ended sign-in and names every list that was left", async () => {
    const send = post();
    const lists = [list("a", async () => Promise.reject(new ImportError("account_expired"))), list("b", async () => listing("b"))];
    const result = await moveLists(lists, () => undefined, send, signal(), () => {});
    expect(result.failed.map((failure) => failure.list.id)).toEqual(["a", "b"]);
    expect(send).not.toHaveBeenCalled();
  });

  it("a cancel leaves what was already sent and sends no more", async () => {
    const controller = new AbortController();
    const send = vi.fn(async () => {
      controller.abort();
      return [summary("a")];
    });
    const second = vi.fn(async () => listing("b"));
    const result = await moveLists([list("a", async () => listing("a")), list("b", second)], () => undefined, send, controller.signal, () => {});
    expect(result.summaries).toHaveLength(1);
    expect(result.failed).toEqual([]);
    expect(send).toHaveBeenCalledOnce();
  });
});
