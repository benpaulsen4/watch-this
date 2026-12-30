import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { db, userContentStatus, type WatchStatusEnum } from "@/lib/db";
import {
  addEpisode,
  addUser,
  emptyDatabase,
  follow,
  tick,
} from "@/test/db/fixtures";

import { reopenReturnedShows } from "./returning";

const SHOW = 100;
const COMPLETED = new Date("2027-01-01T12:00:00Z");
const NOW = new Date("2027-01-10T10:00:00Z");

async function statusOf(userId: string) {
  const [row] = await db
    .select()
    .from(userContentStatus)
    .where(eq(userContentStatus.userId, userId));
  return row!;
}

describe("reopenReturnedShows", () => {
  beforeEach(emptyDatabase);

  it("moves a completed show with a newly aired episode to Watching", async () => {
    const user = await addUser();
    await follow(user, SHOW, "tv", "completed", COMPLETED);
    await addEpisode(SHOW, 2, 1, "2027-01-10");

    expect(await reopenReturnedShows(NOW)).toBe(1);

    const row = await statusOf(user);
    expect(row.status).toBe("watching");
    expect(row.updatedAt).toEqual(NOW);
  });

  it.each([
    ["aired on the day it was completed", 2, "2027-01-01"],
    ["aired before it was completed", 2, "2026-12-31"],
    ["has not aired yet", 2, "2027-01-11"],
    ["has no date", 2, null],
    ["is a special", 0, "2027-01-10"],
  ])("leaves the show when the episode %s", async (_, season, airDate) => {
    const user = await addUser();
    await follow(user, SHOW, "tv", "completed", COMPLETED);
    await addEpisode(SHOW, season, 1, airDate);

    expect(await reopenReturnedShows(NOW)).toBe(0);
    expect((await statusOf(user)).status).toBe("completed");
  });

  it("ignores an episode the user has ticked, but not one they unticked", async () => {
    const ticked = await addUser();
    const unticked = await addUser();
    for (const user of [ticked, unticked])
      await follow(user, SHOW, "tv", "completed", COMPLETED);
    await addEpisode(SHOW, 2, 1, "2027-01-10");
    await tick(ticked, SHOW, 2, 1);
    await tick(unticked, SHOW, 2, 1, false);

    expect(await reopenReturnedShows(NOW)).toBe(1);
    expect((await statusOf(ticked)).status).toBe("completed");
    expect((await statusOf(unticked)).status).toBe("watching");
  });

  it.each<[WatchStatusEnum]>([["planning"], ["paused"], ["dropped"]])(
    "leaves a %s show alone",
    async (status) => {
      const user = await addUser();
      await follow(user, SHOW, "tv", status, COMPLETED);
      await addEpisode(SHOW, 2, 1, "2027-01-10");

      expect(await reopenReturnedShows(NOW)).toBe(0);
    },
  );

  it("leaves a film that shares the show's TMDB id", async () => {
    const user = await addUser();
    await follow(user, SHOW, "movie", "completed", COMPLETED);
    await addEpisode(SHOW, 2, 1, "2027-01-10");

    expect(await reopenReturnedShows(NOW)).toBe(0);
  });

  it("stays completed when completed again, until another episode airs", async () => {
    const user = await addUser();
    await follow(user, SHOW, "tv", "completed", new Date("2027-01-10T11:00Z"));
    await addEpisode(SHOW, 2, 1, "2027-01-10");
    await addEpisode(SHOW, 2, 2, "2027-01-17");

    expect(await reopenReturnedShows(new Date("2027-01-16T10:00Z"))).toBe(0);
    expect(await reopenReturnedShows(new Date("2027-01-17T10:00Z"))).toBe(1);
  });

  it("uses each user's own calendar day", async () => {
    // 23:30 UTC on the 9th: the 10th in Brisbane, still the 9th in New York.
    const now = new Date("2027-01-09T23:30:00Z");
    const brisbane = await addUser({ timezone: "Australia/Brisbane" });
    const newYork = await addUser({ timezone: "America/New_York" });
    for (const user of [brisbane, newYork])
      await follow(user, SHOW, "tv", "completed", COMPLETED);
    await addEpisode(SHOW, 2, 1, "2027-01-10");

    expect(await reopenReturnedShows(now)).toBe(1);
    expect((await statusOf(brisbane)).status).toBe("watching");
    expect((await statusOf(newYork)).status).toBe("completed");
  });

  it("treats an unknown time zone as UTC instead of failing for everyone", async () => {
    const user = await addUser({ timezone: "Mars/Olympus_Mons" });
    await follow(user, SHOW, "tv", "completed", COMPLETED);
    await addEpisode(SHOW, 2, 1, "2027-01-10");

    expect(await reopenReturnedShows(NOW)).toBe(1);
  });

  it("does nothing the second time", async () => {
    const user = await addUser();
    await follow(user, SHOW, "tv", "completed", COMPLETED);
    await addEpisode(SHOW, 2, 1, "2027-01-10");

    expect(await reopenReturnedShows(NOW)).toBe(1);
    expect(await reopenReturnedShows(NOW)).toBe(0);
  });
});
