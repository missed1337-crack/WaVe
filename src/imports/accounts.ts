import type { AccountAnswer, AccountCall, AccountService } from "@/accounts/pageScript";
import { sleep as realSleep, type Sleep } from "./http";
import { ImportError, MAX_ROWS, type ImportRow, type Listing } from "./types";

/** The window where the user signs in; both shells have one, a plain browser has none. */
export interface AccountShell {
  accountOpen(service: AccountService): Promise<"signed-in" | "closed">;
  accountCall(service: AccountService, call: AccountCall): Promise<AccountAnswer>;
  accountClose(service: AccountService): Promise<void>;
  accountForget(service: AccountService): Promise<void>;
}

export type OnProgress = (count: number) => void;

export interface AccountList {
  id: string;
  kind: "likes" | "playlist";
  title: string;
  count?: number;
  cover?: string;
  read(signal: AbortSignal, onProgress: OnProgress): Promise<Listing>;
}

export interface AccountLibrary {
  service: AccountService;
  name: string;
  lists: AccountList[];
}

/** One read made by the signed-in page, with its refusals turned into import errors. */
export type AccountRead = <T>(path: string, params: Record<string, string | number | undefined>, signal: AbortSignal) => Promise<T>;

/** VK allows three calls a second. */
export const CALL_GAP_MS = 350;
const RETRY_MS = 1_500;
const RETRIES = 3;

const PASSING = new Set(["network", "timeout", "vk:1", "vk:6", "vk:10", "http:429", "http:500", "http:502", "http:503", "http:504"]);

function refusal(code: string): ImportError {
  if (code === "signed-out" || code === "vk:5" || code === "http:401") return new ImportError("account_expired");
  if (code === "vk:14") return new ImportError("account_captcha");
  if (code === "http:451") return new ImportError("region_blocked");
  if (code === "network" || code === "timeout") return new ImportError("network");
  if (["vk:15", "vk:201", "http:403", "http:404"].includes(code)) return new ImportError("gone");
  return new ImportError("account_refused", undefined, code);
}

export function createAccountRead(shell: Pick<AccountShell, "accountCall">, service: AccountService, sleep: Sleep = realSleep): AccountRead {
  let first = true;
  return async (path, params, signal) => {
    const sent = Object.fromEntries(Object.entries(params).flatMap(([key, value]) => (value === undefined ? [] : [[key, String(value)]])));
    for (let tries = 0; ; tries += 1) {
      signal.throwIfAborted();
      if (!first) await sleep(tries ? RETRY_MS * tries : CALL_GAP_MS, signal);
      first = false;
      const answer = await shell.accountCall(service, { path, params: sent });
      signal.throwIfAborted();
      if (answer.ok) return answer.value as never;
      if (!PASSING.has(answer.error) || tries >= RETRIES) throw refusal(answer.error);
    }
  };
}

export function listingOf(source: Listing["source"], names: { label: string; likesOf?: string }, rows: ImportRow[], cut: boolean): Listing {
  if (rows.length === 0) throw new ImportError("empty");
  const kept = rows.slice(0, MAX_ROWS);
  const notice = rows.length > MAX_ROWS ? ({ kind: "capped", kept: MAX_ROWS } as const) : cut ? ({ kind: "cut", kept: kept.length } as const) : undefined;
  return { source, ...names, rows: kept, ...(notice ? { notice } : {}) };
}
