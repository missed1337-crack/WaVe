import { describe, expect, it } from "vitest";
import { editionOf, isTrial, trialCore, updateChannel } from "./edition";

describe("edition", () => {
  it("is plain unless the package names the encrypted one", () => {
    expect(editionOf({})).toBe("plain");
    expect(editionOf({ nuvoEdition: "plain" })).toBe("plain");
    expect(editionOf({ nuvoEdition: "Encrypted" })).toBe("plain");
    expect(editionOf({ nuvoEdition: "encrypted" })).toBe("encrypted");
  });

  it("is a trial copy only when the build says so, and then keeps its library apart", () => {
    expect(isTrial({})).toBe(false);
    expect(isTrial({ waveTrial: "true" })).toBe(false);
    expect(isTrial({ waveTrial: true })).toBe(true);
    expect(trialCore("/p")).toMatchObject({ XDG_DATA_HOME: "/p", XDG_CACHE_HOME: "/p", NUVO_CORE_KEYRING_SERVICE: "wave-test-core" });
  });

  it("reads its own update feed", () => {
    expect(updateChannel("plain")).toBeNull();
    expect(updateChannel("encrypted")).toBe("encrypted");
  });
});
