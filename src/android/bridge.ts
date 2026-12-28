/** Calls to the Android app. It answers only this page: the object exists on the loopback origin alone. */
interface NativePort {
  postMessage(message: string): void;
  onmessage: ((event: MessageEvent<string>) => void) | null;
}

export interface Bridge {
  call<T>(op: string, args?: unknown): Promise<T>;
  send(op: string, args?: unknown): void;
  on<T>(event: string, listener: (payload: T) => void): () => void;
}

type Answer = { id: number; value?: unknown; error?: string } | { event: string; payload?: unknown };

export function createBridge(port: NativePort): Bridge {
  const waiting = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>();
  const listeners = new Map<string, Set<(payload: never) => void>>();
  let nextId = 1;
  port.onmessage = ({ data }) => {
    const message = JSON.parse(data) as Answer;
    if ("event" in message) {
      for (const listener of listeners.get(message.event) ?? []) listener(message.payload as never);
      return;
    }
    const call = waiting.get(message.id);
    waiting.delete(message.id);
    if (message.error === undefined) call?.resolve(message.value);
    else call?.reject(new Error(message.error));
  };
  return {
    call: <T>(op: string, args?: unknown) =>
      new Promise<T>((resolve, reject) => {
        const id = nextId++;
        waiting.set(id, { resolve: resolve as (value: unknown) => void, reject });
        port.postMessage(JSON.stringify({ id, op, args }));
      }),
    send: (op, args) => port.postMessage(JSON.stringify({ id: 0, op, args })),
    on: (event, listener) => {
      const set = listeners.get(event) ?? new Set();
      listeners.set(event, set.add(listener));
      return () => set.delete(listener);
    },
  };
}
