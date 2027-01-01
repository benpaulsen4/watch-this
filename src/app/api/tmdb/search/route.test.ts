// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

const tmdb = {
  getTrending: vi.fn(),
  searchMovies: vi.fn(),
  searchMulti: vi.fn(),
  searchTVShows: vi.fn(),
};
const mapAllWithContentStatus = vi.fn();
const discoverTitles = vi.fn();

vi.mock("@/lib/auth/webauthn", () => ({
  getCurrentUser: vi.fn(async () => ({ id: "user-1" })),
}));

vi.mock("@/lib/tmdb/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tmdb/client")>()),
  tmdbClient: tmdb,
}));

vi.mock("@/lib/content-status/service", () => ({
  mapAllWithContentStatus: (...args: unknown[]) =>
    mapAllWithContentStatus(...args),
}));

vi.mock("@/lib/discover/service", () => ({
  discover: (...args: unknown[]) => discoverTitles(...args),
}));

const search = await import("./route");
const discover = await import("../discover/route");
const trending = await import("../trending/route");

const headers = { cookie: "session=valid" };
const get = (path: string) =>
  new NextRequest(`http://localhost/api/tmdb/${path}`, { headers });

const page = (results: unknown[] = []) => ({
  page: 1,
  results,
  total_pages: 2,
  total_results: 30,
});

describe("GET /api/tmdb/search", () => {
  it("searches everything by default and enriches results", async () => {
    tmdb.searchMulti.mockResolvedValue(page([{ id: 1 }]));
    mapAllWithContentStatus.mockResolvedValue([{ tmdbId: 1 }]);
    const response = await search.GET(get("search?q=%20dune%20"));
    expect(tmdb.searchMulti).toHaveBeenCalledWith("dune", 1);
    expect(mapAllWithContentStatus).toHaveBeenCalledWith([{ id: 1 }], "user-1");
    await expect(response.json()).resolves.toEqual({
      page: 1,
      results: [{ tmdbId: 1 }],
      totalPages: 2,
      totalResults: 30,
    });
  });

  it("passes the page to a typed search", async () => {
    tmdb.searchMovies.mockResolvedValue(page());
    await search.GET(get("search?q=dune&type=movie&page=2"));
    expect(tmdb.searchMovies).toHaveBeenCalledWith("dune", 2);
    expect(mapAllWithContentStatus).not.toHaveBeenCalled();
  });

  it("treats an unknown type as all", async () => {
    tmdb.searchMulti.mockResolvedValue(page());
    const response = await search.GET(get("search?q=dune&type=books"));
    expect(response.status).toBe(200);
    expect(tmdb.searchMulti).toHaveBeenCalled();
  });

  it.each([
    ["search?q=%20%20", "Search query is required"],
    ["search?q=dune&page=0", "Page must be between 1 and 500"],
    ["search?q=dune&page=501", "Page must be between 1 and 500"],
  ])("rejects %s", async (path, error) => {
    const response = await search.GET(get(path));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe(error);
  });
});

describe("GET /api/tmdb/discover", () => {
  const ask = async (query: string) => {
    discoverTitles.mockResolvedValue({
      page: 1,
      results: [],
      totalPages: 0,
      totalResults: 0,
    });
    const response = await discover.GET(get(`discover?${query}`));
    return { response, call: discoverTitles.mock.lastCall };
  };

  it("reads every filter", async () => {
    const { call } = await ask(
      "type=tv&genre=drama&genre=war&released=1990s&services=1&sort=rated&page=3",
    );
    expect(call).toEqual([
      expect.objectContaining({ id: "user-1" }),
      {
        type: "tv",
        genres: ["drama", "war"],
        released: "1990s",
        services: true,
        sort: "rated",
      },
      3,
    ]);
  });

  it.each([
    ["nothing", ""],
    ["unknown values", "type=books&genre=abc&released=soon&services=yes&sort=title"],
    ["the parameters it used to take", "genre=18&year=1999&sort_by=vote_average.desc"],
    ["a genre the type lacks", "type=tv&genre=horror"],
  ])("ignores %s", async (_, query) => {
    const { response, call } = await ask(query);
    expect(response.status).toBe(200);
    expect(call![1]).toMatchObject({
      genres: [],
      released: null,
      services: false,
      sort: "popular",
    });
  });

  it("rejects a page TMDB would refuse", async () => {
    const { response } = await ask("page=501");
    expect(response.status).toBe(400);
  });
});

describe("GET /api/tmdb/trending", () => {
  it("defaults to all and week", async () => {
    tmdb.getTrending.mockResolvedValue(page());
    await trending.GET(get("trending"));
    expect(tmdb.getTrending).toHaveBeenCalledWith("all", "week");
  });

  it.each([
    ["trending?media_type=books", 'Media type must be "all", "movie", or "tv"'],
    ["trending?time_window=month", 'Time window must be "day" or "week"'],
  ])("rejects %s", async (path, error) => {
    const response = await trending.GET(get(path));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe(error);
  });
});
