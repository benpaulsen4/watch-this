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
  /** `count` watched titles, the last of them updated `changed` minutes ago. */
  const titles = (count: number, changed = 30 * DAY) =>
    Array.from({ length: count }, (_, i) => ({
      status: "watching",
      updatedAt: ago(i === count - 1 ? changed : 30 * DAY),
    }));
  const dropped = { status: "dropped", updatedAt: ago(30 * DAY) };

  it.each([
    ["with no set", undefined, titles(1), true],
    ["when none has finished", { computedAt: null, sourceCount: 0 }, titles(1), true],
    ["with nothing tracked", undefined, [], false],
    ["with only dropped titles", undefined, [dropped], false],
    ["with only dropped titles left", set(8 * DAY), [dropped], false],
    ["a week on, unchanged", set(7 * DAY), titles(50), true],
    ["just under a week on, unchanged", set(7 * DAY - 1), titles(50), false],
    ["a day on, updated", set(DAY), titles(50, 1), true],
    ["just under a day on, updated", set(DAY - 1), titles(50, 1), false],
    ["10 minutes on, updated, from 9 titles", set(10, 9), titles(9, 1), true],
    ["9 minutes on, updated, from 9 titles", set(9, 9), titles(9, 1), false],
    ["10 minutes on, one of 5 titles missing from the set", set(10, 4), titles(5), false],
    ["a day on, one of 5 titles missing from the set", set(DAY, 4), titles(5), true],
    ["10 minutes on, from 9 titles, one dated in the future", set(10, 9), titles(9, -1), false],
    ["a day on, from 9 titles, one dated in the future", set(DAY, 9), titles(9, -1), true],
    ["10 minutes on, updated, from 10 titles", set(10, 10), titles(10, 1), false],
    ["10 minutes on, unchanged, from 9 titles", set(10, 9), titles(9), false],
    ["a day on, a title added with an old date", set(DAY), titles(51), true],
    ["a day on, a title removed", set(DAY), titles(49), true],
    ["a day on, a title dropped with an old date", set(DAY), [...titles(49), dropped], true],
    ["a day on, a dropped title unchanged", set(DAY), [...titles(50), dropped], false],
    ["just under a day on, a title removed", set(DAY - 1), titles(49), false],
  ])("%s", (_, stored, statuses, expected) => {
    expect(isDue(stored, statuses, NOW)).toBe(expected);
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
    castIds: [1, 2, 3, 4],
    keywordIds: [5, 6, 7, 8, 9],
  };

  it("picks the title with the most in common, of either type", () => {
    const like = findLike(candidate, [
      tracked(1, { keywordIds: [5, 6, 7, 8], castIds: [1] }),
      tracked(2, { keywordIds: [5, 6, 7, 8, 9] }),
    ]);
    expect(like).toEqual({ tmdbId: 2, contentType: "tv" });
  });

  it("breaks a tie by the most recently updated", () => {
    const like = findLike(candidate, [
      tracked(1, { keywordIds: [5, 6, 7, 8] }),
      tracked(2, { keywordIds: [6, 7, 8, 9], updatedAt: ago(1) }),
      tracked(3, { keywordIds: [5, 6, 7, 8] }),
    ]);
    expect(like?.tmdbId).toBe(2);
  });

  it.each([
    ["four keywords", { keywordIds: [5, 6, 7, 8] }, true],
    ["three keywords", { keywordIds: [5, 6, 7] }, false],
    ["three keywords and four cast", { keywordIds: [5, 6, 7], castIds: [1, 2, 3, 4] }, true],
    ["three keywords and three cast", { keywordIds: [5, 6, 7], castIds: [1, 2, 3] }, false],
    ["three keywords and every genre", { keywordIds: [5, 6, 7], genreIds: [18, 80] }, false],
  ])("with %s in common", (_, traits, expected) => {
    expect(findLike(candidate, [tracked(1, traits)]) !== null).toBe(expected);
  });

  it("is not put off by a title with more genres but too little else", () => {
    const like = findLike(
      { ...candidate, genreIds: [18, 80, 35] },
      [
        tracked(1, { keywordIds: [5, 6, 7], genreIds: [18, 80, 35] }),
        tracked(2, { keywordIds: [5, 6, 7, 8] }),
      ],
    );
    expect(like?.tmdbId).toBe(2);
  });

  it("leaves out a title not started", () => {
    const like = findLike(candidate, [
      tracked(1, { keywordIds: [5, 6, 7, 8], status: "planning" }),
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
