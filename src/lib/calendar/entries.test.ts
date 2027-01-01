import { describe, expect, it } from "vitest";

import {
  type EpisodeRow,
  sortEntries,
  toEpisodeEntries,
  toMovieEntries,
} from "./entries";
import type { MovieEntry } from "./types";

const row = (episode: number, overrides: Partial<EpisodeRow> = {}) => ({
  tmdbId: 1,
  season: 2,
  episode,
  name: null,
  airDate: "2027-01-05",
  isFinale: false,
  watched: false,
  seasonSize: 10,
  completedOn: null,
  ...overrides,
});

describe("toEpisodeEntries", () => {
  it("joins one season's episodes on one day", () => {
    const entries = toEpisodeEntries([
      row(3, { name: "Third" }),
      row(2, { name: "Second" }),
      row(4, { airDate: "2027-01-12" }),
      row(5, { season: 3 }),
    ]);

    expect(entries).toHaveLength(3);
    expect(entries[0]).toMatchObject({ first: 2, last: 3, count: 2, name: null });
  });

  it("names a single episode, but not with a placeholder", () => {
    const nameOf = (name: string | null) =>
      toEpisodeEntries([row(5, { name })])[0]!.name;

    expect(nameOf("Salt and Paper")).toBe("Salt and Paper");
    expect(nameOf("Episode 5")).toBeNull();
    expect(nameOf("Episode 5: The Return")).toBe("Episode 5: The Return");
    expect(nameOf(null)).toBeNull();
  });

  it("knows a season released all at once", () => {
    const all = [1, 2, 3].map((n) => row(n, { seasonSize: 3 }));
    expect(toEpisodeEntries(all)[0]!.wholeSeason).toBe(true);
    expect(toEpisodeEntries(all.slice(0, 2))[0]!.wholeSeason).toBe(false);
    expect(toEpisodeEntries([row(1, { seasonSize: 1 })])[0]!.wholeSeason).toBe(
      false,
    );
  });

  it("tags a new season that starts with an episode 0", () => {
    expect(toEpisodeEntries([row(0), row(1)])[0]!.tag).toBe("newSeason");
  });

  it("tags a premiere before a finale", () => {
    const tagOf = (...rows: EpisodeRow[]) => toEpisodeEntries(rows)[0]!.tag;
    expect(tagOf(row(1), row(2, { isFinale: true }))).toBe("newSeason");
    expect(tagOf(row(9), row(10, { isFinale: true }))).toBe("seasonFinale");
    expect(tagOf(row(4))).toBeNull();
  });

  it("counts a day as watched when all of it is, or the show was completed by then", () => {
    const watchedOf = (...rows: EpisodeRow[]) =>
      toEpisodeEntries(rows)[0]!.watched;
    expect(watchedOf(row(1, { watched: true }), row(2))).toBe(false);
    expect(
      watchedOf(row(1, { watched: true }), row(2, { watched: true })),
    ).toBe(true);
    expect(watchedOf(row(1, { completedOn: "2027-01-05" }))).toBe(true);
    expect(watchedOf(row(1, { completedOn: "2027-01-04" }))).toBe(false);
  });
});

describe("toMovieEntries", () => {
  const datesOf = (
    countryDates: { cinema: string | null; home: string | null } | null,
    primaryDate: string | null = "2026-12-16",
  ) =>
    toMovieEntries({ tmdbId: 5, primaryDate, countryDates, watched: false }).map(
      (entry) => [entry.date, entry.tags],
    );

  it("gives cinema and home their own days", () => {
    expect(datesOf({ cinema: "2026-12-18", home: "2027-02-01" })).toEqual([
      ["2026-12-18", ["inCinemas"]],
      ["2027-02-01", ["atHome"]],
    ]);
  });

  it("shares a day between both", () => {
    expect(datesOf({ cinema: "2026-12-18", home: "2026-12-18" })).toEqual([
      ["2026-12-18", ["inCinemas", "atHome"]],
    ]);
  });

  it("uses the main date, untagged, only without the country's", () => {
    expect(datesOf(null)).toEqual([["2026-12-16", []]]);
    expect(datesOf({ cinema: null, home: "2027-02-01" })).toEqual([
      ["2027-02-01", ["atHome"]],
    ]);
    expect(datesOf(null, null)).toEqual([]);
  });
});

describe("sortEntries", () => {
  it("orders by day, then title", () => {
    const movie = (tmdbId: number, date: string): MovieEntry => ({
      kind: "movie",
      tmdbId,
      date,
      tags: [],
      watched: false,
    });
    const names: Record<number, string> = { 1: "Zodiac", 2: "Alien", 3: "Heat" };

    expect(
      sortEntries(
        [movie(3, "2027-02-01"), movie(1, "2027-01-01"), movie(2, "2027-01-01")],
        (entry) => names[entry.tmdbId]!,
      ).map((entry) => entry.tmdbId),
    ).toEqual([2, 1, 3]);
  });
});
