import { createRoot } from "react-dom/client";
import { outgrown } from "@/coreOrigin";
import { calm } from "./motion";
import { Welcome } from "./Welcome";

const LEAVE_MS = 520;

/** Marks the page as covered: the player under it is not there yet. */
function cover(on: boolean): void {
  document.documentElement.toggleAttribute("data-welcome", on);
  const player = document.getElementById("root");
  if (player) player.inert = on;
}

/** The first page. Until the visitor asks for the player, the server knows nothing of the visit; the promise is kept once it may start. */
export function showWelcome(open: () => Promise<void>): Promise<void> {
  const host = document.createElement("div");
  host.id = "wave-welcome";
  document.body.append(host);
  cover(true);
  const root = createRoot(host);
  return new Promise((resolve) => {
    let left = false;
    const leave = () => {
      if (left) return;
      left = true;
      // the player's addresses begin like this: a reload or a bookmark comes back to the player
      history.replaceState(null, "", `${location.pathname}${location.search}#/`);
      // the player picks its layout once, for the window it starts in
      if (outgrown()) return location.reload();
      void open().then(resolve);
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
    root.render(<Welcome onOpen={leave} />);
  });
}
