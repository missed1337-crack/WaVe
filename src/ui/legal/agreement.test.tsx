// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EDITION, EN, RU } from "./agreement";
import { useAgreement } from "./agreementStore";
import { AgreementText } from "./AgreementText";
import { AgreementWindows } from "./AgreementWindows";

describe("the user agreement", () => {
  it("says the same number of things in both languages", () => {
    expect(EN.parts.map(({ points }) => points.length)).toEqual(RU.parts.map(({ points }) => points.length));
    expect(EN.short).toHaveLength(RU.short.length);
    expect(EN.intro).toHaveLength(RU.intro.length);
  });

  it("leaves the licence of the code alone and names the way to reach the developer", () => {
    for (const { parts } of [RU, EN]) {
      const all = parts.flatMap(({ points }) => points).join(" ");
      expect(all).toContain("GNU AGPL v3");
      expect(all).toContain("@devmode_wtf");
    }
  });

  it("shows every point", () => {
    const page = renderToStaticMarkup(<AgreementText locale="ru" />);
    for (const { points } of RU.parts) for (const point of points) expect(page).toContain(point);
  });
});

describe("asking for it", () => {
  let root: Root;
  beforeEach(() => {
    localStorage.clear();
    useAgreement.setState({ accepted: false });
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    root = createRoot(document.body.appendChild(document.createElement("div")));
    act(() => root.render(<AgreementWindows />));
  });

  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = "";
  });

  it("waits for a yes and remembers it until a new edition", async () => {
    const ask = document.querySelector("[data-agreement-ask]")!;
    act(() => ask.querySelector<HTMLButtonElement>("button:last-of-type")!.click());
    expect(localStorage.getItem("wave.agreement")).toBe(String(EDITION));
    expect(document.documentElement.hasAttribute("data-agreement")).toBe(false);
    vi.resetModules();
    const again = async () => (await import("./agreementStore")).useAgreement.getState().accepted;
    expect(await again()).toBe(true);
    vi.resetModules();
    localStorage.setItem("wave.agreement", String(EDITION - 1));
    expect(await again()).toBe(false);
  });

  it("keeps the keyboard from the sign-in page that opens behind it", () => {
    const field = document.body.appendChild(document.createElement("input"));
    act(() => field.focus());
    expect(document.activeElement).not.toBe(field);
    expect(document.activeElement?.contains(document.querySelector("[data-agreement-ask]"))).toBe(true);
  });
});
