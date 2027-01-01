import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { tmdbClient } from "@/lib/tmdb/client";

import { recommend, type RecommendOptions, type TitleTraits } from "./engine";

// Only the constants are needed, and the real module wants a database.
vi.mock("@/lib/db", () => import("@/lib/db/schema"));
vi.mock("@/lib/tmdb/client", () => ({
  tmdbClient: {
    discoverMovies: vi.fn(),
    discoverTVShows: vi.fn(),
    getExtendedMovieDetails: vi.fn(),
    getExtendedTVShowDetails: vi.fn(),
  },
}));

const details = (id: number, genres: number[] = [18]) => ({
  id,
  title: `Film ${id}`,
  name: `Show ${id}`,
  genres: genres.map((genre) => ({ id: genre })),
  release_date: "2020-01-01",
  first_air_date: "2020-01-01",
  vote_average: 7,
  vote_count: 500,
  popularity: 10,
});

const source = (
  tmdbId: number,
  contentType: "movie" | "tv",
  traits: Partial<TitleTraits> = {},
): TitleTraits => ({
  tmdbId,
  contentType,
  genreIds: [18],
  castIds: [],
  keywordIds: [],
  ...traits,
});

const options = (over: Partial<RecommendOptions> = {}): RecommendOptions => ({
  types: ["movie", "tv"],
  exclude: new Set(),
  match: "any",
  pages: 2,
  ...over,
});

const found = (...ids: number[]) =>
  ({ results: ids.map((id) => ({ id })) }) as any;

describe("recommend", () => {
  beforeEach(() => {
    vi.mocked(tmdbClient.discoverMovies).mockResolvedValue(found());
    vi.mocked(tmdbClient.discoverTVShows).mockResolvedValue(found());
    vi.mocked(tmdbClient.getExtendedMovieDetails).mockImplementation(
      async (id) => details(id) as any,
    );
    vi.mocked(tmdbClient.getExtendedTVShowDetails).mockImplementation(
      async (id) => details(id) as any,
    );
  });

  it("searches with the match and number of pages it is given", async () => {
    await recommend([source(1, "movie", { castIds: [7] })], options());

    const searches = vi
      .mocked(tmdbClient.discoverMovies)
      .mock.calls.map(([params]) => params);
    expect(searches).toEqual([
      { page: 1, sortBy: "popularity.desc", match: "any", withCast: [7] },
      { page: 2, sortBy: "popularity.desc", match: "any", withCast: [7] },
      { page: 1, sortBy: "popularity.desc", match: "any", withGenres: [18] },
      { page: 2, sortBy: "popularity.desc", match: "any", withGenres: [18] },
    ]);
    expect(tmdbClient.discoverTVShows).not.toHaveBeenCalled();
  });

  it("puts what shares more first, and leaves out what it is told to", async () => {
    vi.mocked(tmdbClient.discoverTVShows).mockResolvedValue(found(10, 11, 12));
    vi.mocked(tmdbClient.getExtendedTVShowDetails).mockImplementation(
      async (id) => details(id, id === 11 ? [18, 80] : [18]) as any,
    );

    const ranked = await recommend(
      [source(1, "tv", { genreIds: [18, 80] })],
      options({ exclude: new Set(["tv:12", "movie:10"]) }),
    );

    expect(ranked.map((title) => title.tmdbId)).toEqual([11, 10]);
  });

  it("fails on a candidate it cannot fetch, unless told to skip it", async () => {
    vi.mocked(tmdbClient.discoverTVShows).mockResolvedValue(found(10, 11));
    vi.mocked(tmdbClient.getExtendedTVShowDetails).mockImplementation(
      async (id) => {
        if (id === 10) throw new Error("TMDB 500");
        return details(id) as any;
      },
    );
    const sources = [source(1, "tv")];

    await expect(recommend(sources, options())).rejects.toThrow("TMDB 500");
    const ranked = await recommend(sources, options({ skipFailures: true }));
    expect(ranked.map((title) => title.tmdbId)).toEqual([11]);
  });

  it.each([
    [[10, 11], true],
    [[10, 11, 12], false],
  ])("skips %j failing only if that is no more than half", async (bad, kept) => {
    vi.mocked(tmdbClient.discoverTVShows).mockResolvedValue(
      found(10, 11, 12, 13),
    );
    vi.mocked(tmdbClient.getExtendedTVShowDetails).mockImplementation(
      async (id) => {
        if (bad.includes(id)) throw new Error("TMDB 500");
        return details(id) as any;
      },
    );

    const ranked = recommend(
      [source(1, "tv")],
      options({ skipFailures: true }),
    );

    if (kept) await expect(ranked).resolves.toHaveLength(2);
    else await expect(ranked).rejects.toThrow("3 of 4");
  });

  it("passes its request options to searches and details", async () => {
    vi.mocked(tmdbClient.discoverTVShows).mockResolvedValue(found(10));
    const request = { timeoutMs: 1 };

    await recommend([source(1, "tv")], options({ pages: 1, request }));

    expect(tmdbClient.discoverTVShows).toHaveBeenCalledWith(
      expect.anything(),
      request,
    );
    expect(tmdbClient.getExtendedTVShowDetails).toHaveBeenCalledWith(
      10,
      request,
    );
  });

  it("passes one argument when it has no request options", async () => {
    vi.mocked(tmdbClient.discoverTVShows).mockResolvedValue(found(10));

    await recommend([source(1, "tv")], options({ pages: 1 }));

    expect(vi.mocked(tmdbClient.discoverTVShows).mock.calls[0]).toHaveLength(1);
    expect(
      vi.mocked(tmdbClient.getExtendedTVShowDetails).mock.calls[0],
    ).toHaveLength(1);
  });

  describe("with a deadline", () => {
    let clock: number;

    beforeEach(() => {
      clock = 1_000;
      vi.spyOn(Date, "now").mockImplementation(() => clock);
      vi.mocked(tmdbClient.discoverTVShows).mockResolvedValue(
        found(10, 11, 12, 13, 14),
      );
    });
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("starts no detail request after it, and ranks what it has", async () => {
      vi.mocked(tmdbClient.getExtendedTVShowDetails).mockImplementation(
        async (id) => {
          await Promise.resolve();
          clock = 3_000;
          return details(id) as any;
        },
      );

      const ranked = await recommend(
        [source(1, "tv")],
        options({ deadline: 2_000, skipFailures: true }),
      );

      expect(tmdbClient.getExtendedTVShowDetails).toHaveBeenCalledTimes(3);
      expect(ranked.map((title) => title.tmdbId)).toEqual([10, 11, 12]);
    });

    it("fails if it left nothing fetched, when skipping failures", async () => {
      const late = { deadline: 500 };
      await expect(
        recommend(
          [source(1, "tv")],
          options({ ...late, skipFailures: true }),
        ),
      ).rejects.toThrow("ran out of time");
      await expect(
        recommend([source(1, "tv")], options(late)),
      ).resolves.toEqual([]);
      expect(tmdbClient.getExtendedTVShowDetails).not.toHaveBeenCalled();
    });
  });
});
