// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, describe, expect, it, vi, afterEach } from "vitest";
import { ImportError, type AccountLibrary, type ImportActions, type ImportSummary, type Listing, type TransferPorts } from "../../ports/imports";
import { ImportSheet, type ImportSheetProps } from "./ImportSheet";

vi.mock("../../ports/i18n", () => ({
  useTranslation: () => ({
    t: (key: string, vars?: Record<string, unknown>) => (vars ? `${key} ${JSON.stringify(vars)}` : key),
  }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const rows = [{ title: "a", artists: ["Mira Holt"] }];
const likes: Listing = { source: "vk", label: "Mira", likesOf: "Mira", rows };
const road: Listing = { source: "vk", label: "Road", rows };
const library = (): AccountLibrary => ({
  service: "vk",
  name: "Mira",
  lists: [
    { id: "likes", kind: "likes", title: "", count: 5, read: vi.fn(async () => likes) },
    { id: "7_3", kind: "playlist", title: "Road", count: 2, read: vi.fn(async () => road) },
  ],
});

function ports(patch: Partial<TransferPorts> = {}): TransferPorts {
  return {
    signIn: vi.fn(async (_service, _signal, onSignedIn) => {
      onSignedIn();
      return library();
    }),
    profile: vi.fn(async () => ({ ...library(), service: "soundcloud" as const })),
    signOut: vi.fn(async () => {}),
    release: vi.fn(),
    ...patch,
  };
}

const summaryOf = (id: string) => ({ id, status: "running", targetKind: "playlist", targetId: `pl-${id}` }) as ImportSummary;
const fakeActions = (): ImportActions => ({
  list: vi.fn(async () => Promise.reject(new ImportError("vk_account"))),
  post: vi.fn(async (listing: Listing) => [summaryOf(listing.label)]),
  importFile: vi.fn(async () => []),
});

async function mount(transfer: TransferPorts, props: Partial<ImportSheetProps> = {}) {
  const actions = fakeActions();
  await act(async () => {
    root.render(<ImportSheet open onClose={() => {}} onOpenReport={() => {}} actions={actions} transfer={transfer} initialMode="account" {...props} />);
  });
  return actions;
}

const buttons = () => [...document.querySelectorAll("button")];
const click = async (name: string) => {
  const found = buttons().find((b) => b.textContent === name || b.querySelector("b")?.textContent === name);
  await act(async () => found!.click());
};
const text = () => document.body.textContent;

describe("moving an account", () => {
  it("signs in to VK, lists everything ticked, and sends likes to Liked and playlists to new ones", async () => {
    const transfer = ports();
    const onStarted = vi.fn();
    const actions = await mount(transfer, { onStarted });
    await click("ui.imports.account.sign_in_vk");
    expect(transfer.signIn).toHaveBeenCalledWith("vk", expect.any(AbortSignal), expect.any(Function));
    expect(text()).toContain('ui.imports.account.chosen {"chosen":2,"all":2}');
    await click("ui.imports.account.move");
    expect(actions.post).toHaveBeenNthCalledWith(1, likes, { kind: "liked" });
    expect(actions.post).toHaveBeenNthCalledWith(2, road, undefined);
    expect(onStarted).toHaveBeenCalledExactlyOnceWith([summaryOf("Mira"), summaryOf("Road")]);
    expect(text()).toContain('ui.imports.account.started {"lists":2}');
    expect(transfer.release).toHaveBeenCalledWith("vk");
  });

  it("takes only what is ticked, and can put likes into a new playlist", async () => {
    const actions = await mount(ports());
    await click("ui.imports.account.sign_in_vk");
    const boxes = [...document.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
    await act(async () => boxes[1].click());
    await click("ui.imports.target_new");
    await click("ui.imports.account.move");
    expect(vi.mocked(actions.post).mock.calls).toEqual([[likes, undefined]]);
  });

  it("has nothing to move while nothing is ticked", async () => {
    await mount(ports());
    await click("ui.imports.account.sign_in_vk");
    await click("ui.imports.account.select_none");
    expect(buttons().find((b) => b.textContent === "ui.imports.account.move")!.disabled).toBe(true);
    await click("ui.imports.account.select_all");
    expect(buttons().find((b) => b.textContent === "ui.imports.account.move")!.disabled).toBe(false);
  });

  it("goes back to the choice when the user shuts the sign-in page", async () => {
    await mount(ports({ signIn: vi.fn(async () => null) }));
    await click("ui.imports.account.sign_in_soundcloud");
    expect(text()).toContain("ui.imports.account.privacy");
  });

  it("says which lists could not be read and why", async () => {
    const half = library();
    half.lists[1].read = vi.fn(async () => Promise.reject(new ImportError("gone")));
    await mount(ports({ signIn: vi.fn(async () => half) }));
    await click("ui.imports.account.sign_in_vk");
    await click("ui.imports.account.move");
    expect(text()).toContain('ui.imports.account.started {"lists":1}');
    expect(text()).toContain("Roadui.imports.error.gone");
  });

  it("an ended sign-in is dropped and asked for again", async () => {
    const signIn = vi.fn<NonNullable<TransferPorts["signIn"]>>().mockRejectedValueOnce(new ImportError("account_expired")).mockResolvedValueOnce(library());
    const transfer = ports({ signIn });
    await mount(transfer);
    await click("ui.imports.account.sign_in_vk");
    expect(document.querySelector("[role=alert]")?.textContent).toBe("ui.imports.error.account_expired");
    await click("ui.imports.account.again");
    expect(transfer.signOut).toHaveBeenCalledWith("vk");
    expect(text()).toContain("ui.imports.account.chosen");
  });

  it("without a sign-in window offers the public SoundCloud profile", async () => {
    const transfer = ports({ signIn: null });
    await mount(transfer);
    expect(text()).not.toContain("ui.imports.account.sign_in_vk");
    const input = document.querySelector("input[type=text]") as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "nightowl");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click("ui.imports.read");
    expect(transfer.profile).toHaveBeenCalledWith("nightowl", expect.any(AbortSignal));
    expect(text()).toContain("ui.imports.account.chosen");
    expect(text()).not.toContain("ui.imports.account.sign_out");
  });

  it("a VK link leads to the sign-in", async () => {
    await mount(ports(), { initialMode: "link", initialLink: "https://vk.com/music/playlist/1_2" });
    expect(document.querySelector("[role=alert]")?.textContent).toBe("ui.imports.error.vk_account");
    await click("ui.imports.account.sign_in_vk");
    expect(text()).toContain("ui.imports.account.privacy");
  });

  it("closing the sheet stops the reading and lets the page go", async () => {
    let seen: AbortSignal | undefined;
    const transfer = ports({
      signIn: vi.fn((_service, signal) => {
        seen = signal;
        return new Promise<never>(() => {});
      }),
    });
    await mount(transfer);
    await click("ui.imports.account.sign_in_vk");
    await act(async () => root.render(<></>));
    expect(seen?.aborted).toBe(true);
    expect(transfer.release).toHaveBeenCalledWith("vk");
  });
});
