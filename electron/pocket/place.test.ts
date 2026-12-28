import { expect, it, describe } from "vitest";
import { kwinAboveScript, pocketBounds, pocketTop, remembersPlace, validPlace } from "./place";

const SCREEN = { x: 0, y: 0, width: 1600, height: 1000 };

describe("pocketBounds", () => {
  it("starts in the bottom right corner, the drawn shadow outside the gap", () => {
    expect(pocketBounds(null, [SCREEN], SCREEN, 10)).toEqual({ x: 1600 - 390 - 24 - 10, y: 1000 - 150 - 24 - 10, width: 410, height: 170 });
  });

  it("returns to its saved place while a screen still shows it", () => {
    expect(pocketBounds({ size: 390, wide: true, x: 40, y: 60 }, [SCREEN], SCREEN, 0)).toEqual({ x: 40, y: 60, width: 390, height: 150 });
    const gone = pocketBounds({ size: 390, wide: true, x: 2400, y: 60 }, [SCREEN], SCREEN, 0);
    expect(gone).toEqual({ x: 1600 - 390 - 24, y: 1000 - 150 - 24, width: 390, height: 150 });
  });
});

describe("validPlace", () => {
  it("clamps the size and drops half a position", () => {
    expect(validPlace({ size: 9000, wide: true, x: 1.4, y: 2.6 })).toEqual({ size: 520, wide: true, x: 1, y: 3 });
    expect(validPlace({ size: 10, wide: true, x: 5 })).toEqual({ size: 312, wide: true });
    for (const bad of [null, undefined, "x", {}, { size: "300", wide: true }, { size: Number.NaN, wide: true }, { size: 300, x: 1, y: 1 }]) expect(validPlace(bad)).toBeNull();
  });
});

describe("what a desktop allows", () => {
  it("is told apart per session", () => {
    expect(pocketTop("gnome-wayland")).toBe("window-menu");
    expect(pocketTop("gnome-wayland", true)).toBe("app");
    expect(pocketTop("other-wayland")).toBe("none");
    for (const session of ["x11", "windows", "macos", "kde-wayland", "hyprland", "sway"] as const) expect(pocketTop(session)).toBe("app");
    expect(remembersPlace("kde-wayland")).toBe(false);
    expect(remembersPlace("windows")).toBe(true);
  });

  it("the KWin script matches the title only and carries the choice", () => {
    const script = kwinAboveScript('WaVe "Pocket"', false);
    expect(script).toContain('window.caption !== "WaVe \\"Pocket\\""');
    expect(script).toContain("window.keepAbove = false");
  });
});
