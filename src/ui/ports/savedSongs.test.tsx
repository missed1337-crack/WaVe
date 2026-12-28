// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { refreshSavedSongs, useSavedCount, useSavedSongsWatch, useSongSave } from "./savedSongs";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Marks({ ids }: { ids: string[] }) {
  useSavedSongsWatch();
  const first = useSongSave(ids[0]);
  return <p>{`${first ?? "none"} ${useSavedCount(ids)}/${ids.length}`}</p>;
}

it("follows a song from waiting to downloaded and back when its file is deleted", async () => {
  const answers = [
    { saved: ["b"], waiting: ["a"], failed: [] },
    { saved: ["a", "b"], waiting: [], failed: ["c"] },
    { saved: ["b"], waiting: [], failed: [] },
  ];
  const fetch = vi.fn(async () => new Response(JSON.stringify(answers.shift()), { headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", fetch);
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () => root.render(<Marks ids={["a", "b", "c"]} />));
  await act(async () => void (await vi.waitFor(() => expect(host.textContent).toBe("waiting 1/3"))));
  await act(async () => refreshSavedSongs());
  expect(host.textContent).toBe("saved 2/3");
  await act(async () => void window.dispatchEvent(new Event("focus")));
  await act(async () => void (await vi.waitFor(() => expect(host.textContent).toBe("none 1/3"))));
  act(() => root.unmount());
  await refreshSavedSongs();
  expect(fetch).toHaveBeenCalledTimes(3);
});
