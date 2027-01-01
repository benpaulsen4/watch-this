import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";

vi.hoisted(() => {
  process.env.TMDB_ACCESS_TOKEN = "test-key";
});

import { db, tmdbCache } from "@/lib/db";
import { emptyDatabase } from "@/test/db/fixtures";

import { ensureCached } from "./cache-utils";
import { tmdbClient } from "./client";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("ensureCached", () => {
  let details: MockInstance<typeof tmdbClient.getExtendedTVShowDetails>;

  const answer = (name: string) =>
    details.mockResolvedValue({
      name,
      overview: "",
      poster_path: null,
      backdrop_path: null,
      first_air_date: "2020-01-01",
      vote_average: 8,
      vote_count: 1,
      popularity: 1,
      genres: [],
      aggregate_credits: { cast: [] },
      keywords: { results: [] },
    } as any);

  const cachedTitle = async () =>
    (await db.select({ title: tmdbCache.title }).from(tmdbCache))[0]?.title;

  beforeEach(async () => {
    await emptyDatabase();
    details = vi.spyOn(tmdbClient, "getExtendedTVShowDetails");
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("adds a missing title, then leaves it alone while it is fresh", async () => {
    answer("Shōgun");
    await ensureCached(1, "tv");
    await ensureCached(1, "tv");

    expect(await cachedTitle()).toBe("Shōgun");
    expect(details).toHaveBeenCalledTimes(1);
  });

  it("refreshes a title once it is a week old", async () => {
    answer("Old name");
    await ensureCached(1, "tv");
    await db
      .update(tmdbCache)
      .set({ updatedAt: new Date(Date.now() - 8 * DAY_MS) });

    answer("New name");
    await ensureCached(1, "tv");
    expect(await cachedTitle()).toBe("New name");
  });
});

describe("ensureCached's TMDB requests", () => {
  const fetchMock = vi.fn();

  beforeEach(async () => {
    await emptyDatabase();
    fetchMock.mockReset().mockResolvedValue({
      ok: true,
      json: async () => ({
        name: "Shōgun",
        title: "Dune",
        overview: "",
        vote_average: 8,
        vote_count: 1,
        popularity: 1,
        genres: [],
        aggregate_credits: { cast: [] },
        credits: { cast: [] },
        keywords: { results: [], keywords: [] },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "info").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each(["tv", "movie"] as const)(
    "time out, and are still cached, for a new and an old %s",
    async (contentType) => {
      const timeout = vi.spyOn(AbortSignal, "timeout");
      await ensureCached(1, contentType);
      await db
        .update(tmdbCache)
        .set({ updatedAt: new Date(Date.now() - 8 * DAY_MS) });
      await ensureCached(1, contentType);

      expect(timeout.mock.calls).toEqual([[15_000], [15_000]]);
      expect(fetchMock.mock.calls.map(([, options]) => options)).toEqual(
        timeout.mock.results.map(({ value }) =>
          expect.objectContaining({
            signal: value,
            next: { revalidate: 3600 },
          }),
        ),
      );
    },
  );
});
