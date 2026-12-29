import { beforeEach, expect, it } from "vitest";
import { placeCard } from "./SizeEditor";
import { keepSizes, knobsOf, menuSpace, resetZone, setAll, setSize, sizeSheet, useSizes, zonesOf, type Frame } from "./sizes";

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
  expect(knobsOf("menu", phone)).toEqual(["size", "icons"]);
});

it("puts the card where it covers none of the handles", () => {
  const card = { width: 360, height: 400 };
  const view = { width: 1200, height: 780 };
  expect(placeCard(undefined, card, view)).toEqual({ x: 420, y: 190 });
  expect(placeCard({ left: 14, top: 14, width: 68, height: 752 }, card, view)).toEqual({ x: 420, y: 190 });
  expect(placeCard({ left: 826, top: 64, width: 360, height: 560 }, card, view).x + 360).toBeLessThan(826);
});
