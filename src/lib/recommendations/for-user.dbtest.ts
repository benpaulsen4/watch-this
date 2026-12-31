import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { db, tmdbCache, userRecommendations } from "@/lib/db";
import { addTitle, addUser, emptyDatabase, follow } from "@/test/db/fixtures";

import { type FetchedTitle, recommend } from "./engine";
import { updateRecommendations } from "./for-user";

vi.mock("./engine", async (original) => ({
  ...(await original<typeof import("./engine")>()),
  recommend: vi.fn(),
}));

const NOW = new Date("2027-01-10T12:00:00Z");

const suggestion: FetchedTitle = {
  tmdbId: 9,
  contentType: "movie",
  title: "Arrival",
  overview: "",
  posterPath: null,
  backdropPath: null,
  releaseDate: new Date("2016-11-10"),
  voteAverage: "7.6",
  voteCount: 1000,
  popularity: "50",
  genreIds: [],
  castIds: [],
  keywordIds: [5],
  adult: false,
};

const stored = async (userId: string) =>
  (
    await db
      .select()
      .from(userRecommendations)
      .where(eq(userRecommendations.userId, userId))
  )[0];

describe("updateRecommendations", () => {
  let userId: string;

  beforeEach(async () => {
    await emptyDatabase();
    vi.mocked(recommend).mockResolvedValue([suggestion]);
    userId = await addUser();
    await addTitle(1, "tv", "Severance");
    await db.update(tmdbCache).set({ keywordIds: [5] });
    await follow(userId, 1, "tv", "paused");
  });

  it("stores the set, what each is like, and the titles themselves", async () => {
    expect(await updateRecommendations(userId, NOW)).toBe(true);

    expect(await stored(userId)).toMatchObject({
      items: [
        {
          tmdbId: 9,
          contentType: "movie",
          like: { tmdbId: 1, contentType: "tv" },
        },
      ],
      sourceCount: 1,
      computedAt: NOW,
    });
    const cached = await db.select().from(tmdbCache);
    expect(cached.map((title) => title.title)).toContain("Arrival");
  });

  it("learns from everything but dropped, and suggests none of it", async () => {
    await addTitle(2, "tv", "Dropped");
    await follow(userId, 2, "tv", "dropped");

    await updateRecommendations(userId, NOW);

    const [sources, options] = vi.mocked(recommend).mock.calls[0]!;
    expect(sources.map((title) => title.tmdbId)).toEqual([1]);
    expect(options.exclude).toEqual(new Set(["tv:1", "tv:2"]));
  });

  it("does nothing for a user who has only dropped titles", async () => {
    const other = await addUser();
    await follow(other, 1, "tv", "dropped");
    expect(await updateRecommendations(other, NOW)).toBe(false);
    expect(recommend).not.toHaveBeenCalled();
  });

  it("lets only one of two calculations at once through", async () => {
    const results = await Promise.all([
      updateRecommendations(userId, NOW),
      updateRecommendations(userId, NOW),
    ]);
    expect(results.toSorted()).toEqual([false, true]);
    expect(recommend).toHaveBeenCalledTimes(1);
  });

  it("keeps the old set after a failure, and waits before trying again", async () => {
    await updateRecommendations(userId, NOW);
    const later = (minutes: number) =>
      new Date(NOW.getTime() + 7 * 24 * 60 * 60_000 + minutes * 60_000);
    vi.mocked(recommend).mockRejectedValue(new Error("TMDB 500"));

    await expect(updateRecommendations(userId, later(0))).rejects.toThrow();
    expect((await stored(userId))?.items).toHaveLength(1);
    expect(await updateRecommendations(userId, later(4))).toBe(false);
    await expect(updateRecommendations(userId, later(6))).rejects.toThrow();
  });
});
