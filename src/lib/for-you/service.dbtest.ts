import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { db, type StoredRecommendation, userRecommendations } from "@/lib/db";
import { ensureCached } from "@/lib/tmdb/cache-utils";
import {
  addEpisode,
  addTitle,
  addUser,
  emptyDatabase,
  follow,
  schedule,
  tick,
} from "@/test/db/fixtures";

import { getForYou } from "./service";
import type { ForYouItem } from "./types";

vi.mock("@/lib/tmdb/cache-utils", async (original) => ({
  ...(await original<typeof import("@/lib/tmdb/cache-utils")>()),
  ensureCached: vi.fn(),
}));

const SUNDAY = 0;
const MONDAY = 1;

/** Each item as one line, e.g. "Silo: today S3E6". */
const describeItem = (item: ForYouItem) => {
  const what = {
    today: () =>
      item.kind === "today" &&
      (item.watched
        ? "watched"
        : `today${item.episode ? ` S${item.episode.season}E${item.episode.episode}` : ""}`),
    newSeason: () => item.kind === "newSeason" && `season ${item.season}`,
    recommendation: () => item.kind === "recommendation" && `like ${item.like}`,
  }[item.kind]();
  return `${item.content.title}: ${what}`;
};

describe("getForYou", () => {
  let user: { id: string; timezone: string };

  beforeEach(async () => {
    await emptyDatabase();
    // A Sunday.
    vi.useFakeTimers({ now: new Date("2027-01-10T12:00:00Z"), toFake: ["Date"] });
    user = { id: await addUser(), timezone: "UTC" };
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const lines = async (viewer = user) =>
    (await getForYou(viewer)).items.map(describeItem);

  async function scheduled(
    tmdbId: number,
    title: string,
    status: Parameters<typeof follow>[3] = "watching",
    day = SUNDAY,
  ) {
    await addTitle(tmdbId, "tv", title);
    await follow(user.id, tmdbId, "tv", status);
    await schedule(user.id, tmdbId, day);
  }

  async function recommendations(
    items: StoredRecommendation[],
    computedAt: Date | null = new Date("2027-01-10T11:00:00Z"),
  ) {
    await db.insert(userRecommendations).values({
      userId: user.id,
      items,
      sourceCount: 50,
      computedAt,
      claimedAt: new Date("2027-01-10T11:00:00Z"),
    });
  }

  it("orders today's shows, new seasons, then recommendations", async () => {
    await scheduled(1, "Silo");
    await addEpisode(1, 3, 5, "2027-01-03");
    await addEpisode(1, 3, 6, "2027-01-10");
    await tick(user.id, 1, 3, 5);
    await scheduled(2, "Bluey");
    await tick(user.id, 2, 1, 1, true, new Date("2027-01-10T08:00:00Z"));
    await scheduled(3, "Taskmaster", "planning");
    await addTitle(4, "tv", "Severance");
    await follow(user.id, 4, "tv", "watching");
    await addEpisode(4, 3, 1, "2027-01-08");
    await addTitle(5, "tv", "Dark");
    await addTitle(5, "movie", "Arrival");
    await recommendations([
      { tmdbId: 5, contentType: "tv", like: { tmdbId: 4, contentType: "tv" } },
      { tmdbId: 5, contentType: "movie", like: null },
    ]);

    expect(await lines()).toEqual([
      "Silo: today S3E6",
      "Taskmaster: today S1E1",
      "Bluey: watched",
      "Severance: season 3",
      "Dark: like Severance",
      "Arrival: like null",
    ]);
  });

  it("shows only shows for this weekday that are being followed", async () => {
    await scheduled(1, "Paused", "paused");
    await scheduled(2, "Monday's", "watching", MONDAY);
    await scheduled(3, "Not out");
    await addEpisode(3, 1, 1, "2027-01-17");
    await scheduled(4, "Older season");
    await tick(user.id, 4, 2, 3);

    expect(await lines()).toEqual(["Older season: today"]);
  });

  it("takes the day from the user's time zone", async () => {
    await scheduled(1, "Sunday's");
    await scheduled(2, "Monday's", "watching", MONDAY);
    await tick(user.id, 2, 1, 1, true, new Date("2027-01-10T11:00:00Z"));

    // Midday on Sunday in UTC is Monday in Kiritimati. The tick was after
    // midnight there, and still on Sunday in Honolulu.
    const ahead = { ...user, timezone: "Pacific/Kiritimati" };
    const behind = { ...user, timezone: "Pacific/Honolulu" };
    expect((await getForYou(ahead)).today).toBe("2027-01-11");
    expect(await lines(ahead)).toEqual(["Monday's: watched"]);
    expect(await lines(behind)).toEqual(["Sunday's: today S1E1"]);
  });

  // Intl takes this spelling of the zone, and Postgres may not.
  it.each([
    ["an old tick", "2027-01-03T12:00:00Z", "today"],
    // Already the 10th in Calcutta.
    ["a tick from today", "2027-01-09T20:00:00Z", "watched"],
  ])("reads %s in Asia/Calcutta", async (_, watchedAt, what) => {
    await scheduled(1, "Silo");
    await tick(user.id, 1, 1, 1, true, new Date("2026-12-01T12:00:00Z"));
    await tick(user.id, 1, 1, 2, true, new Date(watchedAt));

    expect(await lines({ ...user, timezone: "Asia/Calcutta" })).toEqual([
      `Silo: ${what}`,
    ]);
  });

  it("counts a season as new for 30 days, until some of it is ticked", async () => {
    const show = async (
      id: number,
      title: string,
      airDate: string,
      status: Parameters<typeof follow>[3] = "watching",
      season = 2,
    ) => {
      await addTitle(id, "tv", title);
      await follow(user.id, id, "tv", status);
      await addEpisode(id, season, 1, airDate);
    };
    await show(1, "Today", "2027-01-10");
    await show(2, "30 days ago", "2026-12-11");
    await show(3, "31 days ago", "2026-12-10");
    await show(4, "Tomorrow", "2027-01-11");
    await show(5, "Paused", "2027-01-09", "paused");
    await show(6, "First season", "2027-01-09", "watching", 1);
    await show(7, "Started", "2027-01-09");
    await tick(user.id, 7, 2, 1);
    await show(8, "Two at once", "2027-01-05");
    await addEpisode(8, 3, 1, "2027-01-06");

    expect(await lines()).toEqual([
      "Today: season 2",
      "Two at once: season 3",
      "30 days ago: season 2",
    ]);
  });

  it("shows a show with a new season once, as today's", async () => {
    await scheduled(1, "Silo");
    await addEpisode(1, 1, 1, "2026-01-04");
    await tick(user.id, 1, 1, 1);
    await addEpisode(1, 2, 1, "2027-01-10");

    expect(await lines()).toEqual(["Silo: today S2E1"]);
  });

  it("offers the newest new season with nothing ticked", async () => {
    await addTitle(1, "tv", "Silo");
    await follow(user.id, 1, "tv", "watching");
    await addEpisode(1, 2, 1, "2027-01-03");
    await addEpisode(1, 3, 1, "2027-01-08");
    await tick(user.id, 1, 3, 1);

    expect(await lines()).toEqual(["Silo: season 2"]);
  });

  it("fills up to twelve, without what the user now tracks", async () => {
    await scheduled(1, "Scheduled");
    const items = Array.from({ length: 14 }, (_, i) => ({
      tmdbId: 100 + i,
      contentType: "tv" as const,
      like: null,
    }));
    for (const { tmdbId } of items) await addTitle(tmdbId, "tv", `${tmdbId}`);
    await follow(user.id, 100, "tv", "dropped");
    await recommendations(items);

    const shown = await lines();
    expect(shown).toHaveLength(12);
    expect(shown[1]).toBe("101: like null");
  });

  it("does not say a remake is like its original by the same name", async () => {
    await addTitle(1, "movie", "Dune");
    await follow(user.id, 1, "movie", "completed");
    await addTitle(2, "movie", "Dune");
    await recommendations([
      {
        tmdbId: 2,
        contentType: "movie",
        like: { tmdbId: 1, contentType: "movie" },
      },
    ]);
    expect(await lines()).toEqual(["Dune: like null"]);
  });

  it.each(["paused", "completed"] as const)(
    "says something is like a %s title",
    async (status) => {
      await addTitle(1, "tv", "Severance");
      await follow(user.id, 1, "tv", status);
      await addTitle(2, "tv", "Dark");
      await recommendations([
        { tmdbId: 2, contentType: "tv", like: { tmdbId: 1, contentType: "tv" } },
      ]);
      expect(await lines()).toEqual(["Dark: like Severance"]);
    },
  );

  it("does not say something is like a title since dropped", async () => {
    await addTitle(1, "tv", "Severance");
    await follow(user.id, 1, "tv", "dropped");
    await addTitle(2, "tv", "Dark");
    await recommendations([
      { tmdbId: 2, contentType: "tv", like: { tmdbId: 1, contentType: "tv" } },
    ]);
    expect(await lines()).toEqual(["Dark: like null"]);
  });

  it("never cuts today's shows", async () => {
    for (let id = 1; id <= 13; id++) await scheduled(id, `Show ${id}`);
    await addTitle(50, "tv", "Suggested");
    await recommendations([{ tmdbId: 50, contentType: "tv", like: null }]);
    expect(await lines()).toHaveLength(13);
  });

  it("leaves out a title whose details cannot be fetched", async () => {
    vi.mocked(ensureCached).mockRejectedValue(new Error("TMDB 500"));
    await scheduled(1, "Known");
    await follow(user.id, 2, "tv", "watching");
    await schedule(user.id, 2, SUNDAY);

    expect(await lines()).toEqual(["Known: today S1E1"]);
    expect(ensureCached).toHaveBeenCalledExactlyOnceWith(2, "tv");
  });

  it("does not wait on slow titles, or start more once out of time", async () => {
    const pending: ((error: Error) => void)[] = [];
    vi.mocked(ensureCached).mockImplementation(
      () => new Promise((_, reject) => pending.push(reject)),
    );
    await scheduled(1, "Known");
    for (let id = 2; id <= 7; id++) {
      await follow(user.id, id, "tv", "watching");
      await schedule(user.id, id, SUNDAY);
    }

    const { items } = await getForYou(user, 50);
    expect(items.map(describeItem)).toEqual(["Known: today S1E1"]);
    expect(ensureCached).toHaveBeenCalledTimes(4);

    // Failing late must neither go unhandled nor let the rest start.
    for (const reject of pending) reject(new Error("TMDB 500"));
    await new Promise((resolve) => setImmediate(resolve));
    expect(ensureCached).toHaveBeenCalledTimes(4);
  });

  it("says whether recommendations need working out", async () => {
    const state = async () => {
      const { tracksAnything, recommendations: set } = await getForYou(user);
      return [tracksAnything, set];
    };
    expect(await state()).toEqual([false, "ready"]);

    await addTitle(1, "tv", "Dropped");
    await follow(user.id, 1, "tv", "dropped");
    expect(await state()).toEqual([false, "ready"]);

    await addTitle(2, "movie", "Dune");
    await follow(user.id, 2, "movie", "planning");
    expect(await state()).toEqual([true, "missing"]);

    await recommendations([], new Date("2027-01-10T11:00:00Z"));
    expect(await state()).toEqual([true, "ready"]);

    vi.setSystemTime(new Date("2027-01-17T11:00:00Z"));
    expect(await state()).toEqual([true, "due"]);
  });
});
