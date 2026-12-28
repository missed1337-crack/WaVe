import { describe, expect, it } from "vitest";
import { likesCover } from "./likesCover";

describe("likes cover", () => {
  it("is the WaVe heart", () => {
    expect(likesCover).toContain("liked");
  });
});
