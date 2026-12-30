import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("refreshes what is due, then reopens returned shows", async () => {
    const counts = { refreshed: 1, failed: 0, leftOver: 0 };
    vi.mocked(refreshTitles).mockResolvedValue(counts);

    expect(await runReleaseJob()).toEqual({ ...counts, reopened: 2 });

    const [titles, options] = vi.mocked(refreshTitles).mock.calls[0]!;
    expect(titles).toBe(due);
    expect(options!.deadline! - Date.now()).toBeLessThanOrEqual(240_000);
    expect(options!.deadline! - Date.now()).toBeGreaterThan(200_000);
  });

  it("leaves no timer running when the refresh finishes first", async () => {
    vi.useFakeTimers();
    vi.mocked(refreshTitles).mockResolvedValue({
      refreshed: 1,
      failed: 0,
      leftOver: 0,
    });

    await runReleaseJob();

    expect(vi.getTimerCount()).toBe(0);
  });

  it("stops waiting for a hung refresh after 270 seconds and still reopens", async () => {
    vi.useFakeTimers();
    vi.mocked(refreshTitles).mockReturnValue(new Promise(() => {}));

    const outcome = expect(runReleaseJob()).rejects.toThrow("did not finish");
    await vi.advanceTimersByTimeAsync(269_999);
    expect(reopenReturnedShows).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    await outcome;
    expect(reopenReturnedShows).toHaveBeenCalled();
  });

  it("still reopens returned shows when refreshing fails, and reports it", async () => {
    vi.mocked(listDueTitles).mockRejectedValue(new Error("database down"));

    await expect(runReleaseJob()).rejects.toThrow("database down");
    expect(reopenReturnedShows).toHaveBeenCalled();
  });

  it("logs the refresh error even when reopening fails too", async () => {
    const error = new Error("TMDB down");
    vi.mocked(listDueTitles).mockRejectedValue(error);
    vi.mocked(reopenReturnedShows).mockRejectedValue(new Error("reopen down"));

    await expect(runReleaseJob()).rejects.toThrow("reopen down");
    expect(console.error).toHaveBeenCalledWith(expect.any(String), error);
  });
});
