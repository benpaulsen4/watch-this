import { describe, expect, it, vi } from "vitest";

import { recommend } from "@/lib/recommendations/engine";

import { getListRecommendations } from "./recommendations";

// Reads in order: latest item, cached set, list items, their cache rows.
vi.mock("../db", async () => {
  const schema = await import("@/lib/db/schema");
  const reads = [[], [], [{ tmdbId: 1, contentType: "movie" }], []];
  const query: any = {
    from: () => query,
    where: () => query,
    limit: () => query,
    values: () => query,
    onConflictDoUpdate: () => query,
    then: (resolve: (rows: unknown) => void) => resolve(reads.shift()),
  };
  return {
    ...schema,
    db: { select: () => query, insert: () => ({ ...query, then: undefined }) },
  };
});
vi.mock("./service", () => ({
  getList: async () => ({ access: "owner", listType: "movies" }),
}));
vi.mock("@/lib/tmdb/cache-utils", () => ({ getAllCachedContent: vi.fn() }));
vi.mock("@/lib/recommendations/engine", () => ({
  recommend: vi.fn(),
  saveTitles: vi.fn(),
  titleKey: () => "movie:1",
}));

describe("list recommendations' engine settings", () => {
  it("wants every trait, four pages deep, with no limits or skips", async () => {
    vi.mocked(recommend).mockResolvedValue([]);

    await getListRecommendations("user", "list");

    // Exactly these: no skipFailures, request or deadline.
    expect(vi.mocked(recommend).mock.calls[0]![1]).toStrictEqual({
      types: ["movie"],
      exclude: new Set(["movie:1"]),
      match: "all",
      pages: 4,
    });
  });
});
