// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { syncStatus, type SyncStatus } from "@/data/library/sync";
import { CoreError } from "@/imports/core";
import { useAgreement } from "../legal/agreementStore";
import { AccountStep } from "./AccountStep";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const OWN = "https://music.example.com";
const status = (patch: Partial<SyncStatus> = {}): SyncStatus => ({ account: null, running: false, lastSyncAt: null, lastError: null, changes: 0, ...patch });
const anna = { url: OWN, user: "anna", avatar: null, admin: false, sharePlays: false };

const mocks = vi.hoisted(() => ({ coreRequest: vi.fn(), reload: vi.fn() }));
vi.mock("@/data/core/request", () => ({ coreRequest: mocks.coreRequest, CORE_BASE_URL: "nuvo-core://local" }));
vi.mock("../ports/i18n", () => ({ useTranslation: () => ({ t: (key: string) => key, locale: "ru" }) }));
vi.mock("../ports/core", () => ({ useCoreStatus: () => "ready" }));
vi.mock("../ports/platform", () => ({ onWeb: true, phone: false, reloadPage: mocks.reload }));
vi.mock("./AccountWindows", () => ({ AccountWindows: () => null }));

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  vi.stubEnv("VITE_NUVO_SYNC_SERVER", OWN);
  localStorage.clear();
  useAgreement.setState({ accepted: true });
  mocks.coreRequest.mockReset().mockResolvedValue(status());
  syncStatus.setState({ status: status() });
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

const open = () =>
  act(async () =>
    root.render(
      <AccountStep>
        <main />
      </AccountStep>,
    ),
  );
const button = (text: string) => [...document.querySelectorAll("button")].find((node) => node.textContent === text);

it("lets nobody by without an account, not even when the server is away", async () => {
  await open();
  const inputs = [...document.querySelectorAll("input")];
  act(() =>
    ["anna", "a long password"].forEach((value, index) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(inputs[index], value);
      inputs[index].dispatchEvent(new Event("input", { bubbles: true }));
    }),
  );
  mocks.coreRequest.mockRejectedValueOnce(new CoreError(409, "SYNC_UNREACHABLE"));
  await act(async () => button("settings.sync.sign_in")!.click());
  expect(document.querySelector('[role="alert"]')).not.toBeNull();
  expect(button("ui.account.skip")).toBeUndefined();
  expect(host.querySelector("main")).toBeNull();
});

it("starts the page again once somebody signed in", async () => {
  await open();
  expect(mocks.reload).not.toHaveBeenCalled();
  act(() => syncStatus.setState({ status: status({ account: anna }) }));
  expect(mocks.reload).toHaveBeenCalledOnce();
});

it("asks again when the account was closed or signed out elsewhere", async () => {
  mocks.coreRequest.mockResolvedValue(status({ account: anna }));
  syncStatus.setState({ status: status({ account: anna }) });
  await open();
  expect(host.querySelector("main")).not.toBeNull();
  expect(mocks.reload).not.toHaveBeenCalled();
  act(() => syncStatus.setState({ status: status({ account: anna, lastError: "banned" }) }));
  expect(host.querySelector("main")).toBeNull();
});
