import { asc } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { db, episodeReleases, titleReleases } from "@/lib/db";
import { ensureCached } from "@/lib/tmdb/cache-utils";
import { tmdbClient } from "@/lib/tmdb/client";
import { emptyDatabase } from "@/test/db/fixtures";
import { tmdbError } from "@/test/tmdb-error";

import { refreshTitle, refreshTitles } from "./refresh";

vi.mock("@/lib/tmdb/cache-utils", () => ({ ensureCached: vi.fn() }));

const SHOW = { tmdbId: 100, contentType: "tv" } as const;
const MOVIE = { tmdbId: 200, contentType: "movie" } as const;

const show = (overrides = {}) =>
  ({
    status: "Returning Series",
    last_episode_to_air: { season_number: 1 },
    next_episode_to_air: null,
    seasons: [{ season_number: 1, air_date: "2020-01-01", episode_count: 2 }],
    ...overrides,
  }) as any;

const episode = (episode_number: number, overrides = {}) => ({
  episode_number,
  name: `Name ${episode_number}`,
  air_date: "2027-01-01",
  episode_type: "standard",
  ...overrides,
});

const episodesInDb = () =>
  db
    .select({
      episode: episodeReleases.episodeNumber,
      name: episodeReleases.name,
      airDate: episodeReleases.airDate,
      isFinale: episodeReleases.isFinale,
    })
    .from(episodeReleases)
    .orderBy(asc(episodeReleases.episodeNumber));

const titlesInDb = () => db.select().from(titleReleases);

describe("refreshTitle", () => {
  const details = vi.spyOn(tmdbClient, "getTVShowDetails");
  const season = vi.spyOn(tmdbClient, "getTVSeasonDetails");
  const movie = vi.spyOn(tmdbClient, "getMovieReleaseDates");

  beforeEach(emptyDatabase);

  it("stores a show's episodes, then moves and removes what TMDB changes", async () => {
    details.mockResolvedValue(show());
    season.mockResolvedValue({
      episodes: [episode(1), episode(2, { air_date: "2027-01-08" }), episode(3)],
    } as any);
    await refreshTitle(SHOW);

    season.mockResolvedValue({
      episodes: [
        episode(1),
        episode(2, { air_date: null, episode_type: "finale", name: "Moved" }),
      ],
    } as any);
    await refreshTitle(SHOW);

    expect(await episodesInDb()).toEqual([
      { episode: 1, name: "Name 1", airDate: "2027-01-01", isFinale: false },
      { episode: 2, name: "Moved", airDate: null, isFinale: true },
    ]);
    expect(await titlesInDb()).toHaveLength(1);
    expect(details).toHaveBeenCalledWith(100, { fresh: true });
  });

  it("empties a season TMDB no longer has", async () => {
    details.mockResolvedValue(show());
    season.mockResolvedValueOnce({ episodes: [episode(1)] } as any);
    await refreshTitle(SHOW);
    season.mockRejectedValueOnce(tmdbError(404));
    await refreshTitle(SHOW);

    expect(await episodesInDb()).toEqual([]);
  });

  it("stores a film's dates by country", async () => {
    movie.mockResolvedValue({
      status: "Released",
      release_date: "2026-12-16",
      release_dates: {
        results: [
          {
            iso_3166_1: "US",
            release_dates: [
              { type: 3, release_date: "2026-12-18T00:00:00.000Z" },
            ],
          },
        ],
      },
    } as any);
    await refreshTitle(MOVIE);

    expect(await titlesInDb()).toMatchObject([
      {
        tmdbStatus: "Released",
        primaryDate: "2026-12-16",
        countryDates: { US: { cinema: "2026-12-18", home: null } },
      },
    ]);
  });

  it("records a title TMDB does not have, so it is not asked about daily", async () => {
    details.mockRejectedValue(tmdbError(404));
    await refreshTitle(SHOW);

    expect(await titlesInDb()).toMatchObject([{ tmdbStatus: null }]);
    expect(ensureCached).not.toHaveBeenCalled();
  });

  it("keeps the old data when TMDB fails part way", async () => {
    details.mockResolvedValue(show());
    season.mockResolvedValueOnce({ episodes: [episode(1)] } as any);
    await refreshTitle(SHOW);
    const before = await titlesInDb();

    season.mockRejectedValueOnce(tmdbError(500));
    await expect(refreshTitle(SHOW)).rejects.toThrow("500");

    expect(await episodesInDb()).toHaveLength(1);
    expect(await titlesInDb()).toEqual(before);
  });

  it("carries on past a title that fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    season.mockResolvedValue({ episodes: [] } as any);
    details.mockImplementation(async (id) => {
      if (id === 1) throw tmdbError(500);
      return show();
    });

    const titles = [1, 2, 3].map((tmdbId) => ({ tmdbId, contentType: "tv" as const }));
    expect(await refreshTitles(titles)).toEqual({
      refreshed: 2,
      failed: 1,
      leftOver: 0,
    });
  });

  it("starts nothing after the deadline", async () => {
    expect(
      await refreshTitles([SHOW, MOVIE], { deadline: Date.now() - 1 }),
    ).toEqual({ refreshed: 0, failed: 0, leftOver: 2 });
    expect(details).not.toHaveBeenCalled();
  });
});
