import { BrowserWindow, type Session } from "electron";
import { callExpression, signedInExpression, type AccountAnswer, type AccountCall, type AccountService } from "../../src/accounts/pageScript";
import { AccountHost, type AccountPage } from "./host";
import { isKept, KEPT_COOKIE, startAddress } from "./pages";

const SIZE: Record<AccountService, { width: number; height: number }> = {
  yandex: { width: 960, height: 760 },
  vk: { width: 960, height: 720 },
  soundcloud: { width: 960, height: 760 },
};

const web = (partition: Session) => ({ session: partition, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, spellcheck: false });

/** The service's own page in a window of its own: no preload, and nothing of WaVe is reachable from it. */
function openPage(service: AccountService, partition: Session, parent: () => BrowserWindow | null): AccountPage {
  const window = new BrowserWindow({
    ...SIZE[service],
    show: false,
    autoHideMenuBar: true,
    title: "WaVe",
    parent: parent() ?? undefined,
    webPreferences: { ...web(partition), backgroundThrottling: false },
  });
  const contents = window.webContents;
  contents.setAudioMuted(true);
  contents.setUserAgent(contents.getUserAgent().replace(/ (?:Electron|nuvo)\/\S+/gi, ""));
  // sign-in with another account opens a small window; it stays in the same closed-off session
  contents.setWindowOpenHandler(({ url }) =>
    url.startsWith("https://")
      ? { action: "allow", overrideBrowserWindowOptions: { parent: window, autoHideMenuBar: true, webPreferences: web(partition) } }
      : { action: "deny" },
  );
  // the address stays in sight: this is where a password is typed
  const showAddress = () => {
    if (window.isDestroyed()) return;
    try {
      window.setTitle(new URL(contents.getURL()).host);
    } catch {
      // no page yet
    }
  };
  window.on("page-title-updated", (event) => event.preventDefault());
  contents.on("did-navigate", showAddress);
  const kept = async () => (await partition.cookies.get({ name: KEPT_COOKIE[service] })).some(isKept);
  void kept()
    .catch(() => false)
    .then((known) => (window.isDestroyed() ? undefined : window.loadURL(startAddress(service, known))))
    .catch(() => undefined);
  return {
    kept,
    address: () => (window.isDestroyed() ? "" : contents.getURL()),
    signedIn: () => contents.executeJavaScript(signedInExpression(service)) as Promise<boolean>,
    call: async (call: AccountCall) => JSON.parse((await contents.executeJavaScript(callExpression(service, call))) as string) as AccountAnswer,
    show: () => {
      if (!window.isDestroyed()) window.show();
    },
    hide: () => {
      if (!window.isDestroyed()) window.hide();
    },
    destroy: () => {
      if (!window.isDestroyed()) window.destroy();
    },
    onClosed: (listener) => window.on("closed", listener),
  };
}

export function createAccounts(deps: { partition: (service: AccountService) => Session; parent: () => BrowserWindow | null }): AccountHost {
  return new AccountHost(
    (service) => openPage(service, deps.partition(service), deps.parent),
    async (service) => {
      await deps.partition(service).clearStorageData();
    },
  );
}
