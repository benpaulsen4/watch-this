import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { db, tmdbCache, userRecommendations } from "@/lib/db";
import { tmdbClient } from "@/lib/tmdb/client";
import { addTitle, addUser, emptyDatabase, follow } from "@/test/db/fixtures";

import { type FetchedTitle, recommend } from "./engine";
import { updateRecommendations } from "./for-user";

vi.mock("./engine", async (original) => ({
  ...(await original<typeof import("./engine")>()),
  recommend: vi.fn(),
}));

const NOW = new Date("2027-01-10T12:00:00Z");

const suggestion: FetchedTitle = {
  tmdbId: 9,
  contentType: "movie",
  title: "Arrival",
  overview: "",
  posterPath: null,
  backdropPath: null,
  releaseDate: new Date("2016-11-10"),
  voteAverage: "7.6",
  voteCount: 1000,
  popularity: "50",
  genreIds: [],
  castIds: [],
  keywordIds: [5, 6, 7, 8],
  adult: false,
};

const showDetails = (id: number) =>
  ({
    id,
    name: `Show ${id}`,
    overview: "",
    poster_path: null,
    backdrop_path: null,
    first_air_date: "2020-01-01",
    vote_average: 8,
    vote_count: 500,
    popularity: 1,
    genres: [],
    aggregate_credits: { cast: [] },
    keywords: { results: [{ id: 5 }] },
  }) as any;

const stored = async (userId: string) =>
  (
    await db
      .select()
      .from(userRecommendations)
      .where(eq(userRecommendations.userId, userId))
  )[0];

describe("updateRecommendations", () => {
  let userId: string;

  beforeEach(async () => {
    await emptyDatabase();
    vi.mocked(recommend).mockResolvedValue([suggestion]);
    userId = await addUser();
    await addTitle(1, "tv", "Severance");
    await db.update(tmdbCache).set({ keywordIds: [5, 6, 7, 8] });
    await follow(userId, 1, "tv", "paused");
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const details = () => vi.spyOn(tmdbClient, "getExtendedTVShowDetails");
  const sourceIds = () =>
    vi
      .mocked(recommend)
      .mock.calls[0]![0].map((title) => title.tmdbId)
      .toSorted();

  it("stores the set, what each is like, and the titles themselves", async () => {
    expect(await updateRecommendations(userId, NOW)).toBe(true);

    expect(await stored(userId)).toMatchObject({
      items: [
        {
          tmdbId: 9,
          contentType: "movie",
          like: { tmdbId: 1, contentType: "tv" },
        },
      ],
      sourceCount: 1,
      computedAt: NOW,
    });
    const cached = await db.select().from(tmdbCache);
    expect(cached.map((title) => title.title)).toContain("Arrival");
  });

  describe("a suggested film's runtime", () => {
    const suggestFilm = async (runtime: number | null) => {
      const engine =
        await vi.importActual<typeof import("./engine")>("./engine");
      vi.mocked(recommend).mockImplementation(engine.recommend);
      vi.spyOn(tmdbClient, "discoverMovies").mockResolvedValue({
        results: [{ id: 9 }],
      } as any);
      vi.spyOn(tmdbClient, "discoverTVShows").mockResolvedValue({
        results: [],
      } as any);
      vi.spyOn(tmdbClient, "getExtendedMovieDetails").mockResolvedValue({
        ...showDetails(9),
        title: "Arrival",
        release_date: "2016-11-10",
        adult: false,
        credits: { cast: [] },
        keywords: { keywords: [{ id: 5 }] },
        runtime,
      });
      await follow(userId, 2, "movie", "completed");
      await addTitle(2, "movie", "Dune");
      await db.update(tmdbCache).set({ keywordIds: [5, 6, 7, 8] });
      expect(await updateRecommendations(userId, NOW)).toBe(true);
    };
    const runtimeOf = async (tmdbId: number) =>
      (
        await db.select().from(tmdbCache).where(eq(tmdbCache.tmdbId, tmdbId))
      ).map((title) => title.runtime);

    it("is stored with a new film", async () => {
      await suggestFilm(116);
      expect(await runtimeOf(9)).toEqual([116]);
    });

    it("is stored as unknown when TMDB says 0", async () => {
      await suggestFilm(0);
      expect(await runtimeOf(9)).toEqual([null]);
    });

    it("is filled in where it was missing", async () => {
      await addTitle(9, "movie", "Arrival");
      await suggestFilm(116);
      expect(await runtimeOf(9)).toEqual([116]);
    });

    it.each([null, 0, 90])("is kept when TMDB then says %s", async (runtime) => {
      await addTitle(9, "movie", "Arrival");
      await db.update(tmdbCache).set({ runtime: 116 });
      await suggestFilm(runtime);
      expect(await runtimeOf(9)).toEqual([116]);
    });
  });

  it("learns from everything but dropped, and suggests none of it", async () => {
    await addTitle(2, "tv", "Dropped");
    await follow(userId, 2, "tv", "dropped");

    const before = Date.now();
    await updateRecommendations(userId, NOW);

    const [sources, options] = vi.mocked(recommend).mock.calls[0]!;
    expect(sources.map((title) => title.tmdbId)).toEqual([1]);
    expect(options.exclude).toEqual(new Set(["tv:1", "tv:2"]));
    // By the real clock, whatever `now` says.
    expect(options.deadline).toBeGreaterThanOrEqual(before + 40_000);
    expect(options.deadline).toBeLessThanOrEqual(Date.now() + 40_000);
  });

  it("does nothing for a user who has only dropped titles", async () => {
    const other = await addUser();
    await follow(other, 1, "tv", "dropped");
    expect(await updateRecommendations(other, NOW)).toBe(false);
    expect(recommend).not.toHaveBeenCalled();
  });

  it("caches a followed title that has no row, and uses it", async () => {
    await follow(userId, 2, "tv", "watching");
    details().mockImplementation(async (id) => showDetails(id));

    expect(await updateRecommendations(userId, NOW)).toBe(true);

    expect(sourceIds()).toEqual([1, 2]);
    expect((await stored(userId))?.sourceCount).toBe(2);
    const cached = await db.select().from(tmdbCache);
    expect(cached.map((title) => title.title)).toContain("Show 2");
  });

  it("goes on without a title that cannot be loaded", async () => {
    await follow(userId, 2, "tv", "watching");
    await follow(userId, 3, "tv", "watching");
    details().mockImplementation(async (id) => {
      if (id === 2) throw new Error("TMDB 500");
      return showDetails(id);
    });

    await updateRecommendations(userId, NOW);

    expect(sourceIds()).toEqual([1, 3]);
    expect((await stored(userId))?.sourceCount).toBe(2);
  });

  it("fails, storing no set, when no title can be loaded", async () => {
    const other = await addUser();
    await follow(other, 2, "tv", "watching");
    details().mockRejectedValue(new Error("TMDB 500"));

    await expect(updateRecommendations(other, NOW)).rejects.toThrow();

    expect(recommend).not.toHaveBeenCalled();
    expect((await stored(other))?.computedAt).toBeNull();
  });

  it("loads 4 titles at a time, starting none 15 seconds in", async () => {
    for (const id of [2, 3, 4, 5, 6, 7]) {
      await follow(userId, id, "tv", "watching");
    }
    let late = 0;
    const realNow = Date.now;
    vi.spyOn(Date, "now").mockImplementation(() => realNow() + late);
    const load = details().mockImplementation(async (id) => {
      late = 20_000;
      return showDetails(id);
    });

    await updateRecommendations(userId, NOW);

    expect(load).toHaveBeenCalledTimes(4);
  });

  it("keeps the old set when most detail requests fail", async () => {
    await updateRecommendations(userId, NOW);
    const engine = await vi.importActual<typeof import("./engine")>("./engine");
    vi.mocked(recommend).mockImplementation(engine.recommend);
    vi.spyOn(tmdbClient, "discoverTVShows").mockResolvedValue({
      results: [{ id: 10 }, { id: 11 }],
    } as any);
    details().mockRejectedValue(new Error("TMDB 429"));
    const nextWeek = new Date(NOW.getTime() + 7 * 24 * 60 * 60_000);

    await expect(updateRecommendations(userId, nextWeek)).rejects.toThrow();

    expect(await stored(userId)).toMatchObject({
      items: [{ tmdbId: 9 }],
      computedAt: NOW,
    });
  });

  it("lets only one of two calculations at once through", async () => {
    const results = await Promise.all([
      updateRecommendations(userId, NOW),
      updateRecommendations(userId, NOW),
    ]);
    expect(results.toSorted()).toEqual([false, true]);
    expect(recommend).toHaveBeenCalledTimes(1);
  });

  it("keeps the old set after a failure, and waits before trying again", async () => {
    await updateRecommendations(userId, NOW);
    const later = (minutes: number) =>
      new Date(NOW.getTime() + 7 * 24 * 60 * 60_000 + minutes * 60_000);
    vi.mocked(recommend).mockRejectedValue(new Error("TMDB 500"));

    await expect(updateRecommendations(userId, later(0))).rejects.toThrow();
    expect((await stored(userId))?.items).toHaveLength(1);
    expect(await updateRecommendations(userId, later(4))).toBe(false);
    await expect(updateRecommendations(userId, later(6))).rejects.toThrow();
  });
});
