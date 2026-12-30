import { beforeEach, expect, it } from "vitest";
import { afterMove, inOrder, keepArrangement, NOTHING_MOVED, toggleHidden, useArrange } from "./arrange";

const id = (item: string) => item;

beforeEach(() => keepArrangement(NOTHING_MOVED));

it("keeps the order of the user and puts a new item where it usually stands", () => {
  expect(inOrder(["a", "b", "c"], id, undefined)).toEqual(["a", "b", "c"]);
  expect(inOrder(["a", "b", "c"], id, ["c", "a", "b"])).toEqual(["c", "a", "b"]);
  expect(inOrder(["a", "new", "b", "c"], id, ["c", "a", "b"])).toEqual(["c", "a", "new", "b"]);
  expect(inOrder(["first", "a", "b"], id, ["b", "a"])).toEqual(["first", "b", "a"]);
});

it("moves an item among those on the screen and leaves the hidden ones where they were", () => {
  expect(afterMove(undefined, ["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
  expect(afterMove(["a", "x", "b", "c"], ["a", "b", "c"], 2, 0)).toEqual(["c", "x", "a", "b"]);
  expect(afterMove(["a", "b"], ["a", "b", "c"], 2, 1)).toEqual(["a", "c", "b"]);
});

it("puts an item away and brings it back, but never the way to the settings", () => {
  toggleHidden("menu", "stats", ["home", "stats"]);
  expect(useArrange.getState().kept).toEqual({ order: { menu: ["home", "stats"] }, hidden: { menu: ["stats"] } });
  toggleHidden("menu", "stats", ["home", "stats"]);
  toggleHidden("tail", "settings", ["account", "settings"]);
  expect(useArrange.getState().kept.hidden).toEqual({});
});
