// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { tmdbClient } from "@/lib/tmdb/client";

import { type DiscoverFilters, NO_FILTERS } from "./filters";
import { discover } from "./service";

const saved = vi.hoisted(() => ({ rows: [] as { id: number }[] }));

vi.mock("@/lib/db", async () => ({
  ...(await import("@/lib/db/schema")),
  db: { select: () => ({ from: () => ({ where: async () => saved.rows }) }) },
}));
vi.mock("@/lib/tmdb/client", () => ({
  tmdbClient: { discoverMovies: vi.fn(), discoverTVShows: vi.fn() },
}));
vi.mock("@/lib/content-status/service", () => ({
  mapAllWithContentStatus: async (titles: unknown[]) => titles,
}));

// Already 2027 in Brisbane.
const NOW = new Date("2026-12-31T20:00:00Z");
const user = { id: "u1", country: "AU", timezone: "Australia/Brisbane" };

const film = (id: number, date: string, rating: number, popularity: number) =>
  ({ id, title: "", release_date: date, vote_average: rating, popularity }) as any;
const show = (id: number, date: string, rating: number, popularity: number) =>
  ({ id, name: "", first_air_date: date, vote_average: rating, popularity }) as any;
const found = (results: any[], total_pages = 1) => ({
  page: 1,
  results,
  total_pages,
  total_results: results.length,
});

const ask = (filters: Partial<DiscoverFilters>, page = 1, as = user) =>
  discover(as, { ...NO_FILTERS, ...filters }, page);
const asked = () => ({
  films: vi.mocked(tmdbClient.discoverMovies).mock.lastCall?.[0],
  shows: vi.mocked(tmdbClient.discoverTVShows).mock.lastCall?.[0],
});

describe("discover", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    saved.rows = [];
    vi.mocked(tmdbClient.discoverMovies).mockResolvedValue(
      found([film(1, "2020-01-01", 7, 50), film(2, "2024-01-01", 9, 10)], 3),
    );
    vi.mocked(tmdbClient.discoverTVShows).mockResolvedValue(
      found([show(3, "2022-01-01", 8, 30)], 900),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ["popular", [1, 3, 2]],
    ["rated", [2, 3, 1]],
    ["newest", [2, 3, 1]],
  ] as const)("merges both types by %s", async (sort, ids) => {
    const { results } = await ask({ sort });
    expect(results.map((title: any) => title.id)).toEqual(ids);
  });

  it("has as many pages as the longer list, up to TMDB's limit", async () => {
    expect((await ask({})).totalPages).toBe(500);
    expect((await ask({ type: "movie" })).totalPages).toBe(3);
  });

  it("asks for one type only when one is picked", async () => {
    await ask({ type: "tv" }, 4);
    expect(asked().films).toBeUndefined();
    expect(asked().shows).toMatchObject({ page: 4, match: "any" });
  });

  it("uses each type's own genre ids", async () => {
    await ask({ genres: ["sci-fi", "war", "horror"] });
    expect(asked().films!.withGenres).toEqual([878, 10752, 27]);
    expect(asked().shows!.withGenres).toEqual([10765, 10768]);
  });

  it("does not search a type with none of the genres", async () => {
    await ask({ genres: ["horror"] });
    expect(asked().films!.withGenres).toEqual([27]);
    expect(asked().shows).toBeUndefined();
  });

  it("puts unrated and unreleased titles out of the way", async () => {
    await ask({ sort: "rated" });
    expect(asked().films).toMatchObject({
      sortBy: "vote_average.desc",
      minVotes: 200,
      released: undefined,
    });

    await ask({ sort: "newest" });
    expect(asked().films).toMatchObject({
      sortBy: "primary_release_date.desc",
      minVotes: 10,
      released: { to: "2027-01-01" },
    });
    expect(asked().shows).toMatchObject({ sortBy: "first_air_date.desc" });
  });

  it.each([
    ["2027", "popular", { from: "2027-01-01", to: "2027-12-31" }],
    ["2027", "newest", { from: "2027-01-01", to: "2027-01-01" }],
    ["1990s", "newest", { from: "1990-01-01", to: "1999-12-31" }],
    ["older", "popular", { to: "1979-12-31" }],
  ] as const)("limits %s, sorted by %s", async (released, sort, range) => {
    await ask({ released, sort });
    expect(asked().films!.released).toEqual(range);
  });

  it("limits to saved services, and ignores the filter without any", async () => {
    await ask({ services: true });
    expect(asked().films!.services).toBeUndefined();

    saved.rows = [{ id: 8 }, { id: 337 }];
    await ask({ services: true });
    expect(asked().films!.services).toEqual({ country: "AU", ids: [8, 337] });
    await ask({});
    expect(asked().films!.services).toBeUndefined();
  });

  it("fails if either type does", async () => {
    vi.mocked(tmdbClient.discoverTVShows).mockRejectedValue(new Error("503"));
    await expect(ask({})).rejects.toThrow("503");
  });
});
