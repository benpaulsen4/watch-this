import { describe, expect, it, vi } from "vitest";

import type { FetchedTitle } from "./engine";
import { findLike, isDue, pickBest, type TrackedTitle } from "./for-user";

// Only the constants are needed, and the real module wants a database.
vi.mock("@/lib/db", () => import("@/lib/db/schema"));
vi.mock("@/lib/tmdb/client", () => ({ tmdbClient: {} }));

const NOW = new Date("2027-01-10T12:00:00Z");
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);
const DAY = 24 * 60;

describe("isDue", () => {
  const set = (minutes: number, sourceCount = 50) => ({
    computedAt: ago(minutes),
    sourceCount,
  });

  it.each([
    ["with no set", undefined, ago(1), true],
    ["when none has finished", { computedAt: null, sourceCount: 0 }, ago(1), true],
    ["a week on, unchanged", set(7 * DAY), ago(8 * DAY), true],
    ["just under a week on, unchanged", set(7 * DAY - 1), ago(8 * DAY), false],
    ["a day on, changed", set(DAY), ago(1), true],
    ["just under a day on, changed", set(DAY - 1), ago(1), false],
    ["10 minutes on, changed, from 9 titles", set(10, 9), ago(1), true],
    ["9 minutes on, changed, from 9 titles", set(9, 9), ago(1), false],
    ["10 minutes on, changed, from 10 titles", set(10, 10), ago(1), false],
    ["10 minutes on, unchanged, from 9 titles", set(10, 9), ago(11), false],
  ])("%s", (_, stored, changedAt, expected) => {
    expect(isDue(stored, [{ updatedAt: ago(9 * DAY) }, { updatedAt: changedAt }], NOW)).toBe(expected);
  });
});

const tracked = (
  tmdbId: number,
  over: Partial<TrackedTitle> = {},
): TrackedTitle => ({
  tmdbId,
  contentType: "tv",
  genreIds: [18],
  castIds: [],
  keywordIds: [],
  status: "watching",
  updatedAt: ago(DAY),
  ...over,
});

describe("findLike", () => {
  const candidate = {
    tmdbId: 99,
    contentType: "movie",
    genreIds: [18, 80],
    castIds: [1, 2],
    keywordIds: [5, 6],
  };

  it("picks the title with the most in common, of either type", () => {
    const like = findLike(candidate, [
      tracked(1, { castIds: [1, 2] }),
      tracked(2, { keywordIds: [5, 6] }),
    ]);
    expect(like).toEqual({ tmdbId: 2, contentType: "tv" });
  });

  it("breaks a tie by the most recently updated", () => {
    const like = findLike(candidate, [
      tracked(1, { keywordIds: [5] }),
      tracked(2, { keywordIds: [6], updatedAt: ago(1) }),
      tracked(3, { keywordIds: [5] }),
    ]);
    expect(like?.tmdbId).toBe(2);
  });

  it("finds nothing in a genre alone, or in a title not started", () => {
    const like = findLike(candidate, [
      tracked(1, { genreIds: [18, 80] }),
      tracked(2, { keywordIds: [5, 6], status: "planning" }),
    ]);
    expect(like).toBeNull();
  });
});

describe("pickBest", () => {
  const fetched = (
    tmdbId: number,
    contentType: string,
    releaseDate = "2020-01-01",
  ) =>
    ({
      tmdbId,
      contentType,
      releaseDate: new Date(releaseDate),
    }) as FetchedTitle;
  const ids = (titles: FetchedTitle[]) => titles.map((title) => title.tmdbId);
  const ranked = [1, 2, 3]
    .map((id) => fetched(id, "tv"))
    .concat([11, 12].map((id) => fetched(id, "movie")));

  it("takes the types in turn, starting with the one tracked more", () => {
    const film = tracked(50, { contentType: "movie" });
    expect(ids(pickBest(ranked, [tracked(51)], NOW))).toEqual([1, 11, 2, 12, 3]);
    expect(ids(pickBest(ranked, [film], NOW))).toEqual([11, 1, 12, 2, 3]);
  });

  it("leaves out what is not released or has no date", () => {
    const titles = [
      fetched(1, "tv", "2027-01-11"),
      fetched(2, "tv", "1970-01-01"),
      fetched(3, "tv", "2027-01-10"),
    ];
    expect(ids(pickBest(titles, [tracked(51)], NOW))).toEqual([3]);
  });

  it("keeps twelve of each type", () => {
    const many = Array.from({ length: 20 }, (_, i) => fetched(i, "tv"));
    expect(pickBest(many, [tracked(51)], NOW)).toHaveLength(12);
  });
});
