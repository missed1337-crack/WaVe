import { expect, it, vi } from "vitest";
import { DEFAULT_BINDINGS } from "./data/shortcuts/bindings";
import { navCommands, type NavControls } from "./data/shortcuts/commands";
import { listenAgain, resolveLink, type LinkPorts } from "./links/resolve";
import { CHAPTER_IDS } from "./ui/tour/chapters";

vi.mock("@/features", () => ({ recognitionEnabled: false }));

it("omits Windows recognition commands, bindings and tour steps", () => {
  expect(DEFAULT_BINDINGS).not.toHaveProperty(["nav.recognize"]);
  expect(navCommands({} as NavControls).map((cmd) => cmd.id)).not.toContain("nav.recognize");
  expect(CHAPTER_IDS).not.toContain("recognize");
});

it("resolves a named video without a listen action or recognition requests", async () => {
  const recognize = vi.fn();
  const ports = { recognize, youtubeTrack: async () => ({ id: "demo", title: "Test" }) } as unknown as LinkPorts;
  const signal = new AbortController().signal;
  const url = "https://example.org/demo";
  const result = await resolveLink({ kind: "youtube", id: "demo", url }, ports, vi.fn(), signal);
  expect(result.kind).toBe("track");
  expect(result.kind === "track" && result.listenUrl).toBeUndefined();
  await listenAgain(url, 0, ports, vi.fn(), signal);
  expect(recognize).not.toHaveBeenCalled();
});
