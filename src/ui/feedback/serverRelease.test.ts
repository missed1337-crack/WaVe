import { describe, expect, it, vi } from "vitest";
import { serverRelease } from "./serverRelease";

const release = vi.hoisted(() => ({ platform: "win32", version: "0.6.34" }));
vi.mock("../ports/system", () => ({ appFacts: async () => ({ platform: release.platform, version: "0.6.9" }) }));
vi.mock("../ports/sync", () => ({
  ownServer: () => "https://example.test/",
  releaseVersion: async () => ({ version: release.version }),
}));

describe("WaVe releases", () => {
  it.each([["win32","DotMatrix-Setup.exe"],["android","Android-universal.apk"]])("selects the %s build", async (platform,suffix) => {
    release.platform = platform;
    expect((await serverRelease())?.url).toBe("https://example.test/releases/WaVe-0.6.34-" + suffix);
  });
  it.each(["0.6.8","0.6.9"])("ignores %s", async version => {
    release.version = version;
    expect(await serverRelease()).toBeNull();
  });
  it("rejects malformed manifests", async () => {
    release.version = "../other";
    await expect(serverRelease()).rejects.toThrow();
  });
});
