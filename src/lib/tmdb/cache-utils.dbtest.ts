import { beforeEach, describe, expect, it, vi } from "vitest";

import { db, tmdbCache } from "@/lib/db";
import { emptyDatabase } from "@/test/db/fixtures";

import { ensureCached } from "./cache-utils";
import { tmdbClient } from "./client";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("ensureCached", () => {
  const details = vi.spyOn(tmdbClient, "getExtendedTVShowDetails");

  const answer = (name: string) =>
    details.mockResolvedValue({
      name,
      overview: "",
      poster_path: null,
      backdrop_path: null,
      first_air_date: "2020-01-01",
      vote_average: 8,
      vote_count: 1,
      popularity: 1,
      genres: [],
      aggregate_credits: { cast: [] },
      keywords: { results: [] },
    } as any);

  const cachedTitle = async () =>
    (await db.select({ title: tmdbCache.title }).from(tmdbCache))[0]?.title;

  beforeEach(emptyDatabase);

  it("adds a missing title, then leaves it alone while it is fresh", async () => {
    answer("Shōgun");
    await ensureCached(1, "tv");
    await ensureCached(1, "tv");

    expect(await cachedTitle()).toBe("Shōgun");
    expect(details).toHaveBeenCalledTimes(1);
  });

  it("refreshes a title once it is a week old", async () => {
    answer("Old name");
    await ensureCached(1, "tv");
    await db
      .update(tmdbCache)
      .set({ updatedAt: new Date(Date.now() - 8 * DAY_MS) });

    answer("New name");
    await ensureCached(1, "tv");
    expect(await cachedTitle()).toBe("New name");
  });
});
