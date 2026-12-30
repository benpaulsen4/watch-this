import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { refreshTitles } from "@/lib/releases/refresh";
import {
  addEpisode,
  addTitle,
  addUser,
  emptyDatabase,
  follow,
  tick,
} from "@/test/db/fixtures";

import { getCalendar } from "./service";

vi.mock("@/lib/releases/refresh", () => ({ refreshTitles: vi.fn() }));

const refreshed = (count: number) =>
  vi
    .mocked(refreshTitles)
    .mockResolvedValue({ refreshed: count, failed: 0, leftOver: 0 });

async function viewer(country: string | null = "US", timezone = "UTC") {
  return { id: await addUser({ country, timezone }), country, timezone };
}

describe("getCalendar", () => {
  beforeEach(async () => {
    await emptyDatabase();
    vi.useFakeTimers({ now: new Date("2027-01-10T12:00:00Z"), toFake: ["Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("lists a followed show's episodes with what the user has ticked", async () => {
    const user = await viewer();
    await addTitle(1, "tv", "Shōgun", { tmdbStatus: "Returning Series" });
    await follow(user.id, 1, "tv", "watching");
    await addEpisode(1, 2, 1, "2027-01-05", { name: "The Return" });
    await addEpisode(1, 2, 2, "2027-01-12", { name: "Episode 2" });
    await addEpisode(1, 0, 1, "2027-01-12", { name: "A special" });
    await tick(user.id, 1, 2, 1);

    const calendar = await getCalendar(user);

    expect(calendar).toMatchObject({
      today: "2027-01-10",
      from: "2026-07-01",
      country: "US",
      pending: 0,
      undated: [],
    });
    expect(calendar.titles.map((t) => [t.title, t.watchStatus])).toEqual([
      ["Shōgun", "watching"],
    ]);
    expect(calendar.entries).toMatchObject([
      { date: "2027-01-05", name: "The Return", tag: "newSeason", watched: true },
      { date: "2027-01-12", name: null, tag: null, watched: false },
    ]);
  });

  it("leaves out dropped titles, other people's titles and old episodes", async () => {
    const user = await viewer();
    for (const [id, title] of [
      [1, "Dropped"],
      [2, "Someone else's"],
      [3, "Old"],
    ] as const)
      await addTitle(id, "tv", title, { tmdbStatus: "Returning Series" });
    await follow(user.id, 1, "tv", "dropped");
    await follow(await addUser(), 2, "tv", "watching");
    await follow(user.id, 3, "tv", "watching");
    await addEpisode(1, 1, 1, "2027-01-12");
    await addEpisode(2, 1, 1, "2027-01-12");
    await addEpisode(3, 1, 1, "2026-06-30");

    const calendar = await getCalendar(user);
    expect(calendar.entries).toEqual([]);
    expect(calendar.titles).toEqual([]);
  });

  it("uses the user's country for films, and the main date without one", async () => {
    const dates = {
      tmdbStatus: "Released",
      primaryDate: "2026-12-16",
      countryDates: { US: { cinema: "2026-12-18", home: "2027-02-01" } },
    };
    await addTitle(5, "movie", "Dune: Part Three", dates);

    const american = await viewer("US");
    const elsewhere = await viewer("NZ");
    const unset = await viewer(null);
    const entriesFor = async (user: Awaited<ReturnType<typeof viewer>>) => {
      await follow(user.id, 5, "movie", "planning");
      const { entries } = await getCalendar(user);
      return entries.map((e) => [e.date, e.kind === "movie" && e.tags]);
    };

    expect(await entriesFor(american)).toEqual([
      ["2026-12-18", ["inCinemas"]],
      ["2027-02-01", ["atHome"]],
    ]);
    expect(await entriesFor(elsewhere)).toEqual([["2026-12-16", []]]);
    expect(await entriesFor(unset)).toEqual([["2026-12-16", []]]);
  });

  it("lists announced seasons and undated films, but not finished ones", async () => {
    const user = await viewer();
    await addTitle(1, "tv", "Severance", {
      tmdbStatus: "Returning Series",
      announcedSeason: 3,
    });
    await addTitle(2, "tv", "Cancelled show", {
      tmdbStatus: "Canceled",
      announcedSeason: 2,
    });
    await addTitle(3, "movie", "A film", { tmdbStatus: "Planned" });
    await addTitle(4, "movie", "Lost film", { tmdbStatus: "Released" });
    await follow(user.id, 1, "tv", "completed");
    await follow(user.id, 2, "tv", "completed");
    await follow(user.id, 3, "movie", "planning");
    await follow(user.id, 4, "movie", "planning");

    expect((await getCalendar(user)).undated).toEqual([
      { tmdbId: 3, contentType: "movie", season: null },
      { tmdbId: 1, contentType: "tv", season: 3 },
    ]);
  });

  it("works out today in the user's time zone", async () => {
    vi.setSystemTime(new Date("2027-01-10T23:30:00Z"));
    const dayIn = async (zone: string) =>
      (await getCalendar(await viewer("US", zone))).today;

    expect(await dayIn("Australia/Brisbane")).toBe("2027-01-11");
    expect(await dayIn("America/New_York")).toBe("2027-01-10");
  });

  it("fetches missing titles in batches and reports what is left", async () => {
    const user = await viewer();
    for (let id = 1; id <= 25; id++) await follow(user.id, id, "tv", "planning");

    refreshed(19);
    expect((await getCalendar(user)).pending).toBe(6);
    expect(vi.mocked(refreshTitles).mock.calls[0]![0]).toHaveLength(20);
  });

  it("reports nothing pending when no title could be fetched", async () => {
    const user = await viewer();
    await follow(user.id, 1, "tv", "planning");

    refreshed(0);
    expect((await getCalendar(user)).pending).toBe(0);
  });
});
