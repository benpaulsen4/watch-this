import { beforeEach, describe, expect, it, vi } from "vitest";

import { listDueTitles } from "./followed";
import { runReleaseJob } from "./job";
import { refreshTitles } from "./refresh";
import { reopenReturnedShows } from "./returning";

vi.mock("./followed", () => ({ listDueTitles: vi.fn() }));
vi.mock("./refresh", () => ({ refreshTitles: vi.fn() }));
vi.mock("./returning", () => ({ reopenReturnedShows: vi.fn() }));

describe("runReleaseJob", () => {
  const due = [{ tmdbId: 1, contentType: "tv" as const }];

  beforeEach(() => {
    vi.mocked(listDueTitles).mockResolvedValue(due);
    vi.mocked(reopenReturnedShows).mockResolvedValue(2);
  });

  it("refreshes what is due, then reopens returned shows", async () => {
    const counts = { refreshed: 1, failed: 0, leftOver: 0 };
    vi.mocked(refreshTitles).mockResolvedValue(counts);

    expect(await runReleaseJob()).toEqual({ ...counts, reopened: 2 });

    const [titles, options] = vi.mocked(refreshTitles).mock.calls[0]!;
    expect(titles).toBe(due);
    expect(options!.deadline! - Date.now()).toBeLessThanOrEqual(240_000);
  });

  it("still reopens returned shows when refreshing fails, and reports it", async () => {
    vi.mocked(listDueTitles).mockRejectedValue(new Error("database down"));

    await expect(runReleaseJob()).rejects.toThrow("database down");
    expect(reopenReturnedShows).toHaveBeenCalled();
  });
});
