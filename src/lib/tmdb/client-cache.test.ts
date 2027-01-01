import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.TMDB_API_KEY = "test-key";
});

import { tmdbClient } from "./client";

describe("TMDB response caching", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) });
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "info").mockImplementation(() => {});
  });

  const optionsOf = async (request: Promise<unknown>) => {
    await request;
    return fetchMock.mock.lastCall![1];
  };

  it("caches for an hour by default", async () => {
    expect(await optionsOf(tmdbClient.getTVShowDetails(1))).toMatchObject({
      next: { revalidate: 3600 },
    });
    expect(fetchMock.mock.lastCall![1].signal).toBeUndefined();
  });

  it.each([
    ["a show", () => tmdbClient.getTVShowDetails(1, { fresh: true })],
    ["a season", () => tmdbClient.getTVSeasonDetails(1, 2, { fresh: true })],
    ["a film", () => tmdbClient.getMovieReleaseDates(1, { fresh: true })],
  ])("skips the cache for %s when asked", async (_, request) => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const options = await optionsOf(request());
    expect(options.cache).toBe("no-store");
    expect(options.next).toBeUndefined();
    expect(timeout).toHaveBeenCalledWith(15_000);
    expect(options.signal).toBe(timeout.mock.results.at(-1)!.value);
  });

  it("does not log fresh requests", async () => {
    await tmdbClient.getTVShowDetails(1, { fresh: true });
    expect(console.info).not.toHaveBeenCalled();

    await tmdbClient.getTVShowDetails(1);
    expect(console.info).toHaveBeenCalledOnce();
  });
});
