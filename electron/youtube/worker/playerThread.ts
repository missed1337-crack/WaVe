import { PAGE_SETUP, openPlayer } from "./tvPlayer";
import type { SolvedScript } from "./transform";

// A phone needs a few seconds to read the three megabytes of the player.
export const LOAD_TIMEOUT_MS = 15_000;
export const ANSWER_TIMEOUT_MS = 5000;

const THREAD_SOURCE = `onmessage = ({ data }) => {
  try {
    if (data.code !== undefined) {
      ${PAGE_SETUP}
      new Function(data.code)();
      if (!globalThis.nuvoSolvers?.length) throw new Error("no URL helper");
      return postMessage({ id: data.id, value: "" });
    }
    const answers = new Set();
    let failure;
    for (const solve of globalThis.nuvoSolvers) {
      try {
        const answer = solve({ [data.kind]: data.value })[data.kind];
        if (typeof answer === "string" && answer) answers.add(answer);
      } catch (error) {
        failure = error;
      }
    }
    if (answers.size !== 1) throw new Error(answers.size ? "the URL helpers disagree" : "the URL helper gave nothing: " + failure);
    postMessage({ id: data.id, value: [...answers][0] });
  } catch (error) {
    postMessage({ id: data.id, error: String(error) });
  }
};`;

interface Waiting {
  resolve(value: string): void;
  reject(error: Error): void;
  timer: ReturnType<typeof setTimeout>;
}

/** The TV player in a thread of its own: loaded once, asked per track, ended when it hangs. */
class PlayerThread {
  private waiting = new Map<number, Waiting>();
  private nextId = 1;
  private ended: Error | null = null;

  private constructor(private readonly thread: Worker) {
    thread.onmessage = ({ data }: MessageEvent<{ id: number; value?: string; error?: string }>) => {
      const entry = this.waiting.get(data.id);
      if (!entry) return;
      this.waiting.delete(data.id);
      clearTimeout(entry.timer);
      if (data.error === undefined) entry.resolve(data.value ?? "");
      else entry.reject(new Error(data.error));
    };
    thread.onerror = (event: ErrorEvent) => this.end(new Error(event.message || "player script failed"));
  }

  static async open(code: string): Promise<PlayerThread> {
    const url = URL.createObjectURL(new Blob([THREAD_SOURCE], { type: "text/javascript" }));
    try {
      const opened = new PlayerThread(new Worker(url));
      await opened.ask({ code }, LOAD_TIMEOUT_MS).catch((error: Error) => {
        opened.end(error);
        throw error;
      });
      return opened;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  get alive(): boolean {
    return this.ended === null;
  }

  ask(job: { code: string } | { kind: "n" | "sig"; value: string }, timeoutMs = ANSWER_TIMEOUT_MS): Promise<string> {
    if (this.ended) return Promise.reject(this.ended);
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.end(new Error("player script timed out")), timeoutMs);
      this.waiting.set(id, { resolve, reject, timer });
      this.thread.postMessage({ id, ...job });
    });
  }

  end(error: Error): void {
    if (this.ended) return;
    this.ended = error;
    this.thread.terminate();
    for (const { reject, timer } of this.waiting.values()) {
      clearTimeout(timer);
      reject(error);
    }
    this.waiting.clear();
  }
}

export async function solvePlayer(script: string): Promise<SolvedScript> {
  const code = openPlayer(script);
  let opening = PlayerThread.open(code);
  await opening;
  const ask = async (kind: "n" | "sig", value: string): Promise<string> => {
    if (!(await opening.catch(() => null))?.alive) opening = PlayerThread.open(code);
    return (await opening).ask({ kind, value });
  };
  return {
    n: (value) => ask("n", value),
    sig: (value) => ask("sig", value),
    close: () => void opening.then((thread) => thread.end(new Error("closed"))).catch(() => undefined),
  };
}
