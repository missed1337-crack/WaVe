import { describe, expect, it } from "vitest";
import { listLink, type ListPorts } from "@/imports/flow";
import { IMPORT_MODES } from "./importSources";

describe("import sources", () => {
  it("VK opens the sign-in, because its playlist links are refused without one", async () => {
    const unused = () => Promise.reject(new Error("no request expected"));
    const ports = { fetch: unused, youtube: {}, daemon: {} } as unknown as ListPorts;
    const refused = await listLink("https://vk.com/music/playlist/-147845620_2", ports, new AbortController().signal).catch(
      (error: { code?: string }) => error.code,
    );
    expect(refused).toBe("vk_account");
    expect(IMPORT_MODES.vk).toBe("account");
  });
});
