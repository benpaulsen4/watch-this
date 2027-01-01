import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { db, episodeWatchStatus } from "@/lib/db";
import { addUser, emptyDatabase, follow } from "@/test/db/fixtures";

import { batchUpdateEpisodeStatusesSchemas } from "./schemas";
import { batchUpdateEpisodeStatuses } from "./service";

vi.mock("@/lib/tmdb/client", async (original) => ({
  ...(await original<object>()),
  tmdbClient: {
    getTVShowDetails: vi.fn(async () => {
      throw new Error("offline");
    }),
  },
}));

describe("the most episodes the API accepts at once", () => {
  beforeEach(async () => {
    await emptyDatabase();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("is written in one go, and reset again", async () => {
    const userId = await addUser();
    await follow(userId, 1, "tv", "watching");
    const all = (watched: boolean) =>
      batchUpdateEpisodeStatusesSchemas.body.parse({
        tmdbId: 1,
        episodes: Array.from({ length: 5000 }, (_, i) => ({
          seasonNumber: 1,
          episodeNumber: i + 1,
          watched,
        })),
      }).episodes;
    const countTicked = () =>
      db.$count(
        episodeWatchStatus,
        and(
          eq(episodeWatchStatus.userId, userId),
          eq(episodeWatchStatus.watched, true),
        ),
      );

    await batchUpdateEpisodeStatuses(userId, 1, all(true));
    expect(await countTicked()).toBe(5000);

    await batchUpdateEpisodeStatuses(userId, 1, all(false));
    expect(await countTicked()).toBe(0);
  });
});
