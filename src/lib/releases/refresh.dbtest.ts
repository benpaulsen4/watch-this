import { asc } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { db, episodeReleases, titleReleases } from "@/lib/db";
import { ensureCached } from "@/lib/tmdb/cache-utils";
import { tmdbClient } from "@/lib/tmdb/client";
import { addEpisode, emptyDatabase } from "@/test/db/fixtures";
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

const storedSeasons = async () =>
  (
    await db
      .select({ season: episodeReleases.seasonNumber })
      .from(episodeReleases)
      .orderBy(asc(episodeReleases.seasonNumber))
  ).map((row) => row.season);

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
    expect(season).toHaveBeenCalledWith(100, 1, { fresh: true });
    expect(ensureCached).toHaveBeenCalledWith(100, "tv");
  });

  it("empties a season TMDB no longer has", async () => {
    details.mockResolvedValue(show());
    season.mockResolvedValueOnce({ episodes: [episode(1)] } as any);
    await refreshTitle(SHOW);
    season.mockRejectedValueOnce(tmdbError(404));
    await refreshTitle(SHOW);

    expect(await episodesInDb()).toEqual([]);
  });

  it.each([
    ["emptied", [{ season_number: 3, air_date: null, episode_count: 0 }]],
    ["no longer listed", []],
  ])("removes the episodes of a season %s", async (_, third) => {
    // Season 1 is too old to fetch but still listed.
    await addEpisode(100, 1, 1, "2019-01-01");
    await addEpisode(100, 3, 1, "2027-02-01");
    details.mockResolvedValue(
      show({
        last_episode_to_air: { season_number: 2 },
        seasons: [
          { season_number: 1, air_date: "2019-01-01", episode_count: 1 },
          { season_number: 2, air_date: "2020-01-01", episode_count: 1 },
          ...third,
        ],
      }),
    );
    season.mockResolvedValue({ episodes: [episode(1)] } as any);
    await refreshTitle(SHOW);

    expect(await storedSeasons()).toEqual([1, 2]);
  });

  it("keeps the episodes of a season whose episode count lags at zero", async () => {
    details.mockResolvedValue(
      show({
        seasons: [
          { season_number: 1, air_date: "2020-01-01", episode_count: 0 },
        ],
      }),
    );
    season.mockResolvedValue({ episodes: [episode(1)] } as any);
    await refreshTitle(SHOW);

    expect(await storedSeasons()).toEqual([1]);
  });

  it("removes every episode of a show TMDB no longer has", async () => {
    await addEpisode(100, 1, 1, "2027-01-01");
    details.mockRejectedValue(tmdbError(404));
    await refreshTitle(SHOW);

    expect(await storedSeasons()).toEqual([]);
  });

  it("leaves a show's episodes when a film with the same id is gone", async () => {
    await addEpisode(100, 1, 1, "2027-01-01");
    movie.mockRejectedValue(tmdbError(404));
    await refreshTitle({ tmdbId: 100, contentType: "movie" });

    expect(await storedSeasons()).toEqual([1]);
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
    expect(movie).toHaveBeenCalledWith(200, { fresh: true });
    expect(ensureCached).toHaveBeenCalledWith(200, "movie");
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

  it("has at most four titles in progress at once", async () => {
    let running = 0;
    let peak = 0;
    details.mockImplementation(async () => {
      peak = Math.max(peak, ++running);
      await new Promise((resolve) => setTimeout(resolve, 20));
      running -= 1;
      throw tmdbError(404);
    });

    const titles = Array.from({ length: 10 }, (_, i) => ({
      tmdbId: i + 1,
      contentType: "tv" as const,
    }));
    await refreshTitles(titles);

    expect(peak).toBe(4);
  });

  it("starts nothing after the deadline", async () => {
    expect(
      await refreshTitles([SHOW, MOVIE], { deadline: Date.now() - 1 }),
    ).toEqual({ refreshed: 0, failed: 0, leftOver: 2 });
    expect(details).not.toHaveBeenCalled();
  });
});
