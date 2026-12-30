import { beforeEach, expect, it } from "vitest";
import { placeCard } from "./SizeEditor";
import { isLight, keepSizes, knobsOf, menuSpace, resetZone, setAll, setSize, sizeSheet, useSizes, zonesOf, type Frame } from "./sizes";

const beta: Frame = { phone: false, beta: true, side: true, railOpen: false };
const sizes = () => useSizes.getState().sizes;

beforeEach(() => keepSizes({}));

it("writes no rules while everything has its usual size", () => {
  expect(sizeSheet({}, beta, 82)).toBe("");
  setSize("menu", "size", 120);
  setSize("menu", "size", 100);
  expect(sizes()).toEqual({});
});

it("keeps every size inside its limits and remembers it", () => {
  setSize("player", "width", 10);
  setSize("menu", "size", 999);
  expect(sizes()).toEqual({ player: { width: 70 }, menu: { size: 150 } });
  expect(JSON.parse(localStorage.getItem("wave.sizes")!)).toEqual(sizes());
  resetZone("menu");
  expect(sizes()).toEqual({ player: { width: 70 } });
});

it("gives the page the space that a wider or larger menu leaves", () => {
  expect(menuSpace(82, {}, beta)).toBe(82);
  expect(menuSpace(82, { menu: { size: 150, width: 200 } }, beta)).toBe(225);
  expect(menuSpace(0, { menu: { size: 150 } }, beta)).toBe(0);
  // inside the scaled player the same space is counted in its own pixels
  expect(sizeSheet({ player: { size: 80 } }, beta, 82)).toContain("--rail-space:102.5px");
});

it("sizes everything at once without counting the page twice", () => {
  setAll(120, zonesOf(beta));
  expect(sizes().page).toEqual({ size: 120 });
  expect(sizes().mixes).toBeUndefined();
});

it("lifts the phone's player over a larger menu", () => {
  const phone: Frame = { phone: true, beta: true, side: false, railOpen: false };
  expect(sizeSheet({ menu: { size: 150 } }, phone, 0)).toContain('[data-zone="player"]{zoom:1;bottom:calc(123px');
  expect(zonesOf(phone)).not.toContain("queue");
  expect(knobsOf("menu", phone)).toEqual(["size", "icons", "round"]);
});

it("keeps corners as they are set, a square one too, and rounds covers everywhere at once", () => {
  setSize("menu", "round", 0);
  setSize("arts", "round", 100);
  setSize("player", "cover_round", 20);
  expect(sizes()).toEqual({ menu: { round: 0 }, arts: { round: 50 }, player: { cover_round: 20 } });
  const sheet = sizeSheet(sizes(), beta, 82);
  expect(sheet).toContain('[data-zone="menu"]{border-radius:0px!important;}');
  expect(sheet).toContain('[data-cover="square"]');
  expect(sheet).toContain("border-radius:50%!important");
});

it("paints a pane and turns its words dark on a light colour, but not under a thin one", () => {
  const sheet = (depth: number) => sizeSheet({}, beta, 82, { menu: { color: "#f3f4f7", depth } });
  expect(sheet(80)).toContain("color-mix(in srgb,#f3f4f7 80%,transparent)");
  expect(sheet(80)).toContain("--n-ink:#0c0d10");
  expect(sheet(20)).not.toContain("--n-ink:");
  expect([isLight("#ffffff"), isLight("#1d4ed8")]).toEqual([true, false]);
});

it("puts the card where it covers none of the handles", () => {
  const card = { width: 360, height: 400 };
  const view = { width: 1200, height: 780 };
  expect(placeCard(undefined, card, view)).toEqual({ x: 420, y: 190 });
  expect(placeCard({ left: 14, top: 14, width: 68, height: 752 }, card, view)).toEqual({ x: 420, y: 190 });
  expect(placeCard({ left: 826, top: 64, width: 360, height: 560 }, card, view).x + 360).toBeLessThan(826);
});
