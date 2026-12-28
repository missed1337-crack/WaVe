import { beforeEach, describe, expect, it, vi } from "vitest";

const core = vi.hoisted(() => ({ coreRequest: vi.fn() }));
vi.mock("../core/request", () => core);
const changes = vi.hoisted(() => ({ notifyLibraryChanged: vi.fn() }));
vi.mock("./changes", () => changes);

const { readSync, syncStatus } = await import("./sync");
const answer = (count: number) => core.coreRequest.mockResolvedValueOnce({ account: null, running: false, lastSyncAt: null, lastError: null, changes: count });

describe("following the core's sync", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    syncStatus.setState({ status: null });
  });

  it("reads the library again only when the server changed it", async () => {
    answer(0);
    await readSync();
    expect(changes.notifyLibraryChanged).not.toHaveBeenCalled();
    answer(3);
    await readSync();
    answer(3);
    await readSync();
    expect(changes.notifyLibraryChanged).toHaveBeenCalledTimes(1);
  });

  it("reads again after the core restarted and counts from zero", async () => {
    answer(3);
    await readSync();
    answer(1);
    await readSync();
    expect(changes.notifyLibraryChanged).toHaveBeenCalledTimes(2);
  });
});
