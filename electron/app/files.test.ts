// @vitest-environment node
import { describe, expect, it } from "vitest";
import { documentName, validateSaveDocument } from "./files";

describe("export payloads", () => {
  it("accepts only ids, never paths", () => {
    expect(validateSaveDocument({ kind: "playlist", id: "p1", title: "Mix", format: "m3u8" })).toEqual({
      kind: "playlist",
      id: "p1",
      title: "Mix",
      format: "m3u8",
    });
    expect(validateSaveDocument({ kind: "library", format: "m3u8" })).toBeNull();
    expect(validateSaveDocument({ kind: "playlist", id: "../x", title: "Mix", format: "csv" })).toBeNull();
  });

  it("names documents safely", () => {
    expect(documentName("Road / Trip: 2026", "m3u8")).toBe("Road _ Trip_ 2026.m3u8");
    expect(documentName("..", "json")).toBe("WaVe.json");
  });
});
