import { describe, expect, it } from "vitest";

import type { EpisodesEntry, MovieEntry } from "@/lib/calendar/types";

import {
  addDays,
  addMonths,
  entryDetail,
  groupByMonth,
  isHighlight,
  monthWeeks,
} from "./days";

const episodes = (overrides: Partial<EpisodesEntry> = {}): EpisodesEntry => ({
  kind: "episodes",
  tmdbId: 1,
  date: "2027-01-05",
  season: 2,
  first: 2,
  last: 2,
  count: 1,
  name: null,
  wholeSeason: false,
  tag: null,
  watched: false,
  ...overrides,
});
const movie: MovieEntry = {
  kind: "movie",
  tmdbId: 5,
  date: "2027-02-01",
  tags: ["atHome"],
  watched: false,
};

describe("days and months", () => {
  it("steps across month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2027-01", -2)).toBe("2026-11");
  });

  it("lays a month out in weeks from Monday", () => {
    const weeks = monthWeeks("2027-01");
    expect(weeks).toHaveLength(5);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    // 1 January 2027 is a Friday.
    expect(weeks[0]!.indexOf("2027-01-01")).toBe(4);
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
  });
});

describe("groupByMonth", () => {
  it("groups by day and month, always including today", () => {
    const groups = groupByMonth(
      [episodes(), episodes({ tmdbId: 2 }), movie],
      "2027-01-10",
    );
    expect(
      groups.map((g) => [g.month, g.days.map((d) => [d.day, d.entries.length])]),
    ).toEqual([
      ["2027-01", [["2027-01-05", 2], ["2027-01-10", 0]]],
      ["2027-02", [["2027-02-01", 1]]],
    ]);
  });
});

describe("entryDetail", () => {
  it.each([
    [episodes({ name: "Salt and Paper" }), "S2E2 · Salt and Paper"],
    [episodes(), "S2E2"],
    [episodes({ first: 1, last: 3, count: 3 }), "S2E1–3 · 3 episodes"],
    [episodes({ first: 1, last: 5, count: 2 }), "S2E1 · 2 episodes"],
    [
      episodes({ first: 1, last: 10, count: 10, wholeSeason: true }),
      "Season 2 · 10 episodes",
    ],
    [movie, "Movie"],
  ])("describes %o as %s", (entry, detail) => {
    expect(entryDetail(entry)).toBe(detail);
  });
});

describe("isHighlight", () => {
  it("picks out movies, premieres and finales", () => {
    expect(isHighlight(movie)).toBe(true);
    expect(isHighlight(episodes({ tag: "seasonFinale" }))).toBe(true);
    expect(isHighlight(episodes())).toBe(false);
  });
});
