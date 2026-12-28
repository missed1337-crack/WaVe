import type { AccountAnswer, AccountCall, AccountService } from "../../src/accounts/pageScript";
import { onServicePage } from "./pages";

export interface AccountPage {
  /** The last sign-in left its cookie, so the page may well open signed in. */
  kept(): Promise<boolean>;
  address(): string;
  signedIn(): Promise<boolean>;
  call(call: AccountCall): Promise<AccountAnswer>;
  show(): void;
  hide(): void;
  destroy(): void;
  onClosed(listener: () => void): void;
}

export type AccountOpened = "signed-in" | "closed";

export const POLL_MS = 700;
/** A kept sign-in shows within this time; after it the user gets the window. */
export const QUIET_MS = 9_000;
export const CALL_TIMEOUT_MS = 30_000;
const LOOK_TIMEOUT_MS = 5_000;

interface Opened {
  page: AccountPage;
  result: Promise<AccountOpened>;
  ready: boolean;
  close(): void;
}

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export class AccountHost {
  private readonly opened = new Map<AccountService, Opened>();

  constructor(
    private readonly openPage: (service: AccountService) => AccountPage,
    private readonly clear: (service: AccountService) => Promise<void>,
  ) {}

  /** Answers at once when the last sign-in still holds; otherwise the window waits for the user. */
  open(service: AccountService): Promise<AccountOpened> {
    const known = this.opened.get(service);
    if (known) {
      if (!known.ready) known.page.show();
      return known.result;
    }
    const page = this.openPage(service);
    let live = true;
    const entry: Opened = {
      page,
      ready: false,
      result: Promise.resolve("closed"),
      close: () => {
        if (!live) return;
        live = false;
        if (this.opened.get(service) === entry) this.opened.delete(service);
        page.destroy();
      },
    };
    page.onClosed(entry.close);
    const signIn = async (): Promise<AccountOpened> => {
      const openedAt = Date.now();
      let shown = false;
      const quietMs = (await page.kept().catch(() => false)) ? QUIET_MS : 0;
      while (live) {
        const own = onServicePage(service, page.address());
        if (own && (await Promise.race([page.signedIn().catch(() => false), wait(LOOK_TIMEOUT_MS).then(() => false)]))) {
          if (!live) break;
          entry.ready = true;
          page.hide();
          return "signed-in";
        }
        if (live && !shown && Date.now() - openedAt >= quietMs) {
          shown = true;
          page.show();
        }
        await wait(POLL_MS);
      }
      return "closed";
    };
    this.opened.set(service, entry);
    entry.result = signIn();
    return entry.result;
  }

  async call(service: AccountService, call: AccountCall): Promise<AccountAnswer> {
    const entry = this.opened.get(service);
    if (!entry?.ready || !onServicePage(service, entry.page.address())) return { ok: false, error: "signed-out" };
    return Promise.race([
      entry.page.call(call).catch((): AccountAnswer => ({ ok: false, error: "network" })),
      wait(CALL_TIMEOUT_MS).then((): AccountAnswer => ({ ok: false, error: "timeout" })),
    ]);
  }

  close(service: AccountService): void {
    this.opened.get(service)?.close();
  }

  async forget(service: AccountService): Promise<void> {
    this.close(service);
    await this.clear(service);
  }

  dispose(): void {
    for (const entry of this.opened.values()) entry.close();
  }
}
