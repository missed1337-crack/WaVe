import { createRoot } from "react-dom/client";
import { outgrown } from "@/coreOrigin";
import { calm } from "./Figure";
import { Welcome } from "./Welcome";

export interface Door {
  /** Asks the server for this visitor's player once; fails when there is none. */
  enter(): Promise<void>;
  /** The same, but goes on asking and says what is wrong on the player's own page. */
  open(): Promise<void>;
}

const LEAVE_MS = 520;

/** Marks the page as covered: the player under it stays hidden and draws nothing. */
function cover(on: boolean): void {
  document.documentElement.toggleAttribute("data-welcome", on);
  const player = document.getElementById("root");
  if (player) player.inert = on;
  window.dispatchEvent(new Event("wave:welcome"));
}

/**
 * The first page. The promise is kept once the visitor's player may start: either to be opened or, unseen, to play the
 * song in the window. Until then the server knows nothing of the visit.
 */
export function showWelcome(door: Door): Promise<void> {
  const host = document.createElement("div");
  host.id = "wave-welcome";
  document.body.append(host);
  cover(true);
  const root = createRoot(host);
  return new Promise((resolve) => {
    let entered: Promise<void> | null = null;
    let left = false;
    const enter = () => {
      entered ??= door.enter().then(resolve, (error: unknown) => {
        entered = null;
        throw error;
      });
      return entered;
    };
    const open = () => {
      if (left) return;
      left = true;
      // the player's addresses begin like this: a reload or a bookmark comes back to the player
      history.replaceState(null, "", `${location.pathname}${location.search}#/`);
      // the player picks its layout once, for the window it starts in
      if (!entered && outgrown()) return location.reload();
      void (entered ?? Promise.reject(new Error("not asked yet"))).catch(() => door.open().then(resolve));
      cover(false);
      host.dataset.leaving = "";
      setTimeout(
        () => {
          root.unmount();
          host.remove();
        },
        calm() ? 0 : LEAVE_MS,
      );
    };
    root.render(<Welcome onEnter={enter} onOpen={open} />);
  });
}
