import { act } from "react";
import { createRoot } from "react-dom/client";
import { it, expect } from "vitest";
import { CoverBack } from "./CoverBack";

it("renders the thumbnail immediately and replaces it only on successful full cover load", () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const show = (id: string) => act(() => root.render(<CoverBack src={"https://example.test/" + id} />));
  show("one");
  const [small, full] = host.querySelectorAll("img");
  expect(small.hidden).toBe(false);
  expect(full.getAttribute("fetchpriority")).toBe("high");
  act(() => {
    full.dispatchEvent(new Event("load"));
  });
  expect(small.hidden).toBe(true);
  show("two");
  const [next, failed] = host.querySelectorAll("img");
  act(() => {
    failed.dispatchEvent(new Event("error"));
  });
  expect(next.hidden).toBe(false);
  expect(failed.hidden).toBe(true);
  expect(host.innerHTML).not.toContain("/one");
  act(() => root.unmount());
});
