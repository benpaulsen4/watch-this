import { describe, expect, it } from "vitest";

import {
  announcedSeason,
  calendarStart,
  seasonsToFetch,
  toCountryDates,
  toDay,
  toEpisodeDays,
} from "./tmdb";

const FROM = "2026-07-01";

const show = (
  last: number | null,
  next: number | null,
  seasons: [number: number, airDate: string | null, episodes: number][],
) =>
  ({
    last_episode_to_air: last === null ? null : { season_number: last },
    next_episode_to_air: next === null ? null : { season_number: next },
    seasons: seasons.map(([season_number, air_date, episode_count]) => ({
      season_number,
      air_date,
      episode_count,
    })),
  }) as Parameters<typeof seasonsToFetch>[0];

describe("toDay", () => {
  it.each([
    ["2026-12-18", "2026-12-18"],
    ["2026-12-18T00:00:00.000Z", "2026-12-18"],
    ["", null],
    [null, null],
    ["soon", null],
  ])("reads %s as %s", (value, day) => {
    expect(toDay(value)).toBe(day);
  });
});

describe("calendarStart", () => {
  it.each([
    ["2027-01-10", "2026-07-01"],
    ["2026-08-31", "2026-02-01"],
  ])("starts %s at %s", (today, from) => {
    expect(calendarStart(today)).toBe(from);
  });
});

describe("seasonsToFetch", () => {
  it.each([
    ["the last aired season, however old", show(2, null, [[1, "2019-01-01", 8], [2, "2020-01-01", 8]]), [2]],
    ["the last and the next", show(2, 3, [[2, "2020-01-01", 8], [3, "2027-02-01", 8]]), [2, 3]],
    ["the one before, when the last began in range", show(3, null, [[1, "2024-01-01", 8], [2, "2026-05-01", 8], [3, "2026-10-01", 8]]), [2, 3]],
    ["later seasons only once they have episodes", show(2, null, [[2, "2020-01-01", 8], [3, null, 1], [4, null, 0]]), [2, 3]],
    ["no specials", show(0, null, [[0, "2026-12-01", 3]]), []],
    ["a show yet to air", show(null, 1, [[1, "2027-03-01", 8]]), [1]],
  ])("fetches %s", (_, details, seasons) => {
    expect(seasonsToFetch(details, FROM)).toEqual(seasons);
  });
});

describe("toEpisodeDays", () => {
  it("keeps the last of a repeated episode and reads missing fields as null", () => {
    const episode = (episode_number: number, overrides = {}) =>
      ({ episode_number, name: "Name", air_date: "2027-01-01", ...overrides }) as any;

    expect(
      toEpisodeDays(2, [
        episode(1, { name: "First copy" }),
        episode(1, { name: "" , air_date: ""}),
        episode(2, { episode_type: "finale" }),
        episode(3, { episode_type: "mid_season" }),
      ]),
    ).toEqual([
      { seasonNumber: 2, episodeNumber: 1, name: null, airDate: null, isFinale: false },
      { seasonNumber: 2, episodeNumber: 2, name: "Name", airDate: "2027-01-01", isFinale: true },
      { seasonNumber: 2, episodeNumber: 3, name: "Name", airDate: "2027-01-01", isFinale: false },
    ]);
  });
});

describe("announcedSeason", () => {
  const dated = (seasonNumber: number) => ({
    seasonNumber,
    episodeNumber: 1,
    name: null,
    airDate: "2027-01-01",
    isFinale: false,
  });

  it.each([
    ["a listed season beyond the last", show(2, null, [[2, "2025-01-16", 10], [3, null, 0]]), [], 3],
    ["nothing between seasons", show(2, null, [[2, "2025-01-16", 10]]), [], null],
    ["nothing when the next season is dated", show(2, null, [[2, "2025-01-16", 10], [3, null, 2]]), [dated(3)], null],
    ["season 1 for a show yet to air", show(null, null, []), [], 1],
    ["nothing for specials", show(1, null, [[0, null, 0], [1, "2025-01-16", 10]]), [], null],
  ])("finds %s", (_, details, episodes, season) => {
    expect(announcedSeason(details, episodes)).toBe(season);
  });
});

describe("toCountryDates", () => {
  const country = (...dates: [type: number, day: string][]) =>
    toCountryDates([
      {
        iso_3166_1: "US",
        release_dates: dates.map(([type, day]) => ({
          type,
          release_date: `${day}T00:00:00.000Z`,
        })),
      },
    ]).US;

  it("takes the earliest wide release over a limited one", () => {
    expect(
      country([2, "2026-11-01"], [3, "2026-12-18"], [3, "2026-12-16"]),
    ).toEqual({ cinema: "2026-12-16", home: null });
  });

  it("falls back to a limited release, and to TV for home", () => {
    expect(country([2, "2026-11-01"], [6, "2027-01-05"])).toEqual({
      cinema: "2026-11-01",
      home: "2027-01-05",
    });
  });

  it("prefers digital for home", () => {
    expect(country([6, "2027-01-05"], [4, "2027-02-01"])?.home).toBe(
      "2027-02-01",
    );
  });

  it("leaves out a country with only a premiere or a disc", () => {
    expect(country([1, "2026-10-01"], [5, "2027-03-01"])).toBeUndefined();
  });
});
