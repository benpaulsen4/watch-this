import { beforeEach, describe, expect, it } from "vitest";

import { addTitle, addUser, emptyDatabase, follow } from "@/test/db/fixtures";

import { listDueTitles, listMissingTitles } from "./followed";

const NOW = new Date("2027-01-10T10:00:00Z");
const daysAgo = (days: number) =>
  new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);

describe("listDueTitles", () => {
  beforeEach(emptyDatabase);

  it("lists each followed title once, never-fetched first and then oldest", async () => {
    const [a, b] = [await addUser(), await addUser()];
    const active = { tmdbStatus: "Returning Series" };
    await addTitle(1, "tv", "Yesterday", { ...active, fetchedAt: daysAgo(1) });
    await addTitle(2, "tv", "Older", { ...active, fetchedAt: daysAgo(2) });
    for (const user of [a, b])
      for (const id of [1, 2, 3]) await follow(user, id, "tv", "watching");
    await follow(a, 4, "tv", "dropped");

    expect((await listDueTitles(NOW)).map((t) => t.tmdbId)).toEqual([3, 2, 1]);
  });

  it.each([
    ["tv", "Returning Series", null, 1, true],
    ["tv", "Returning Series", null, 0.5, false],
    ["tv", "Ended", null, 1, false],
    ["tv", "Ended", null, 31, true],
    ["movie", "Post Production", null, 1, true],
    ["movie", "Released", "2026-12-16", 1, true],
    ["movie", "Released", "2020-01-01", 1, false],
    ["movie", "Released", "2020-01-01", 31, true],
    ["movie", null, null, 1, false],
  ] as const)(
    "%s, status %s, dated %s, fetched %s days ago: due %s",
    async (contentType, tmdbStatus, primaryDate, age, due) => {
      await addTitle(1, contentType, "Title", {
        tmdbStatus,
        primaryDate,
        fetchedAt: daysAgo(age),
      });
      await follow(await addUser(), 1, contentType, "planning");

      expect(await listDueTitles(NOW)).toHaveLength(due ? 1 : 0);
    },
  );
});

describe("listMissingTitles", () => {
  beforeEach(emptyDatabase);

  it("lists the user's own unfetched titles, leaving out dropped ones", async () => {
    const user = await addUser();
    await addTitle(1, "tv", "Fetched");
    await follow(user, 1, "tv", "watching");
    // Same id as the fetched show, but a film.
    await follow(user, 1, "movie", "planning");
    await follow(user, 2, "tv", "dropped");
    await follow(await addUser(), 3, "tv", "watching");

    expect(await listMissingTitles(user)).toEqual([
      { tmdbId: 1, contentType: "movie" },
    ]);
  });
});
