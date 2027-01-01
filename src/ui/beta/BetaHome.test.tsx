// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

const now = vi.hoisted(() => ({ id: "two" as string | null }));
vi.mock("../ports/player", async (original) => ({ ...(await original<object>()), usePlaying: () => true, usePlayingId: () => now.id }));
vi.mock("../shell/ArtistLinks", () => ({ ArtistLinks: ({ track }: { track: { artists: string } }) => track.artists }));
vi.mock("../screens/entity/useTrackMenu", () => ({ useTrackMenu: () => ({ element: null, onContextMenu: () => undefined }) }));

import { SongChart } from "./BetaHome";

const song = (id: string, durationMs: number) => ({ id, title: `Song ${id}`, artists: "Somebody", durationMs, coverUrl: "" }) as never;

it("tells how long a song is, and shows the one that plays with dots instead", () => {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(<SongChart songs={[song("one", 61_000), song("two", 90_000), song("three", 0)]} onPlay={() => undefined} />);
  expect(container.querySelectorAll("li")).toHaveLength(3);
  expect([...container.querySelectorAll("time")].map((time) => time.textContent)).toEqual(["1:01"]);
  expect(container.querySelector("[data-current]")?.getAttribute("data-song")).toBe("two");
});
