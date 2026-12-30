import { describe, expect, it } from "vitest";
import { welcomeWanted } from "./wanted";

const visit = { search: "", hash: "", standalone: false };

describe("welcomeWanted", () => {
  it("greets whoever opens the site's address", () => {
    expect(welcomeWanted(visit)).toBe(true);
    expect(welcomeWanted({ ...visit, search: "?from=chat", hash: "#plans" })).toBe(true);
  });

  it("goes straight to the player for an installed icon, a link into it and a reload", () => {
    expect(welcomeWanted({ ...visit, search: "?bar" })).toBe(false);
    expect(welcomeWanted({ ...visit, standalone: true })).toBe(false);
    expect(welcomeWanted({ ...visit, hash: "#/library" })).toBe(false);
  });
});
