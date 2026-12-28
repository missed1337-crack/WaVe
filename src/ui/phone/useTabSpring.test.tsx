// @vitest-environment jsdom
import { act, useRef } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { useTabSpring } from "./useTabSpring";

function Dock({ selected }: { selected: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useTabSpring(ref, selected);
  return <div ref={ref}><nav>{[0, 1, 2, 3].map(i => <a key={i} />)}</nav></div>;
}

it("fades at the profile position when entering Search and restores the current tab on exit", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    act(() => root.render(<Dock selected={3} />));
    const nav = host.querySelector("nav")!;
    expect(nav.style.getPropertyValue("--slide")).toBe("300%");
    act(() => root.render(<Dock selected={-1} />));
    expect(nav.style.getPropertyValue("--slide")).toBe("300%");
    expect(nav.querySelector("[data-lit]")).toBeNull();
    act(() => root.render(<Dock selected={2} />));
    expect(nav.style.getPropertyValue("--slide")).toBe("200%");
    expect(nav.children[2].hasAttribute("data-lit")).toBe(true);
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
