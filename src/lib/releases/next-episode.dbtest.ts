import { beforeEach, describe, expect, it, vi } from "vitest";

import { db, episodeWatchStatus } from "@/lib/db";
import { markNextEpisodeWatched } from "@/lib/episodes/service";
import { tmdbClient } from "@/lib/tmdb/client";
import {
  addEpisode,
  addUser,
  emptyDatabase,
  follow,
  tick,
} from "@/test/db/fixtures";
import { tmdbError } from "@/test/tmdb-error";

import { getNextEpisodes } from "./next-episode";

vi.mock("@/lib/tmdb/client", async (original) => ({
  ...(await original<typeof import("@/lib/tmdb/client")>()),
  tmdbClient: {
    getTVShowDetails: vi.fn(),
    getTVSeasonDetails: vi.fn(),
    getTVEpisodeDetails: vi.fn(),
  },
}));

const SHOW = 1;
const TODAY = "2027-01-10";
const PAST = "2027-01-03";
const FUTURE = "2027-01-17";

type Episode = [season: number, episode: number, airDate: string | null];

/** Has TMDB list `episodes`, and nothing else. */
function onTmdb(episodes: Episode[]) {
  const ofSeason = (season: number) =>
    episodes
      .filter(([s]) => s === season)
      .map(([, episode_number, air_date]) => ({ episode_number, air_date }));

  vi.mocked(tmdbClient.getTVShowDetails).mockResolvedValue({
    id: SHOW,
    name: "Show",
    status: "Returning Series",
    seasons: [...new Set(episodes.map(([season]) => season))].map((season) => ({
      season_number: season,
      episode_count: ofSeason(season).length,
    })),
  } as any);
  vi.mocked(tmdbClient.getTVSeasonDetails).mockImplementation(
    async (_, season) => ({ episodes: ofSeason(season) }) as any,
  );
  vi.mocked(tmdbClient.getTVEpisodeDetails).mockImplementation(
    async (_, season, episode) => {
      const found = ofSeason(season).find((e) => e.episode_number === episode);
      if (!found) throw tmdbError(404);
      return { ...found, name: "Episode" } as any;
    },
  );
}

// `stored` is what the release job kept, when that is not all of it.
const cases: {
  name: string;
  episodes: Episode[];
  stored?: Episode[];
  ticked: [season: number, episode: number][];
  next: string;
}[] = [
  {
    name: "nothing ticked",
    episodes: [
      [1, 1, PAST],
      [1, 2, PAST],
    ],
    ticked: [],
    next: "S1E1",
  },
  {
    name: "nothing ticked and not out",
    episodes: [[1, 1, FUTURE]],
    ticked: [],
    next: "notOut",
  },
  {
    name: "mid-season",
    episodes: [
      [2, 1, PAST],
      [2, 2, TODAY],
    ],
    ticked: [[2, 1]],
    next: "S2E2",
  },
  {
    name: "a skipped episode behind the latest ticked",
    episodes: [
      [2, 1, PAST],
      [2, 2, PAST],
      [2, 3, FUTURE],
    ],
    ticked: [[2, 2]],
    next: "notOut",
  },
  {
    name: "a gap in the numbering",
    episodes: [
      [2, 1, PAST],
      [2, 3, PAST],
    ],
    ticked: [[2, 1]],
    next: "S2E3",
  },
  {
    name: "the end of a season, with the next out",
    episodes: [
      [2, 1, PAST],
      [3, 1, PAST],
    ],
    ticked: [[2, 1]],
    next: "S3E1",
  },
  {
    name: "the end of the last season",
    episodes: [[2, 1, PAST]],
    ticked: [[2, 1]],
    next: "notOut",
  },
  {
    name: "a next episode with no date",
    episodes: [
      [2, 1, PAST],
      [2, 2, null],
    ],
    ticked: [[2, 1]],
    next: "notOut",
  },
  {
    name: "a season that is not stored",
    episodes: [
      [1, 1, PAST],
      [1, 2, PAST],
      [9, 1, PAST],
    ],
    stored: [[9, 1, PAST]],
    ticked: [[1, 1]],
    next: "unknown",
  },
  {
    name: "a hole after the ticked season",
    episodes: [
      [1, 1, PAST],
      [2, 1, PAST],
      [3, 1, PAST],
    ],
    stored: [
      [1, 1, PAST],
      [3, 1, PAST],
    ],
    ticked: [[1, 1]],
    next: "unknown",
  },
  {
    name: "a next season that is stored without its first episode",
    episodes: [
      [1, 1, PAST],
      [2, 2, PAST],
      [3, 1, PAST],
    ],
    ticked: [[1, 1]],
    next: "notOut",
  },
  {
    name: "nothing ticked and no first episode",
    episodes: [[1, 2, PAST]],
    ticked: [],
    next: "notOut",
  },
  {
    name: "nothing ticked and season 1 not stored",
    episodes: [
      [1, 1, PAST],
      [2, 1, PAST],
    ],
    stored: [[2, 1, PAST]],
    ticked: [],
    next: "S1E1",
  },
];

describe("getNextEpisodes", () => {
  let userId: string;

  beforeEach(async () => {
    await emptyDatabase();
    vi.useFakeTimers({ now: new Date(`${TODAY}T12:00:00Z`), toFake: ["Date"] });
    userId = await addUser();
    await follow(userId, SHOW, "tv", "watching");
    return () => vi.useRealTimers();
  });

  it.each(cases)("$name", async ({ episodes, stored, ticked, next }) => {
    onTmdb(episodes);
    for (const episode of stored ?? episodes)
      await addEpisode(SHOW, ...episode);
    for (const episode of ticked) await tick(userId, SHOW, ...episode);

    const found = (await getNextEpisodes(userId, [SHOW], TODAY)).get(SHOW)!;
    expect(
      typeof found === "string" ? found : `S${found.season}E${found.episode}`,
    ).toBe(next);

    // The tick has to agree with the card it is on.
    const expected =
      typeof found === "string"
        ? undefined
        : { seasonNumber: found.season, episodeNumber: found.episode };
    const marked = await markNextEpisodeWatched(userId, SHOW, expected);
    if (found === "notOut") expect(typeof marked).toBe("string");
    else if (found === "unknown") expect(marked).toHaveProperty("episode");
    else
      expect(marked).toMatchObject({
        episodeDetails: {
          seasonNumber: found.season,
          episodeNumber: found.episode,
        },
      });
  });

  it.each([
    ["is out", PAST],
    ["is not out", FUTURE],
  ])("ticks nothing when another episode is next and %s", async (_, airDate) => {
    onTmdb([
      [6, 4, PAST],
      [6, 5, airDate],
    ]);
    await tick(userId, SHOW, 6, 4);

    const expected = { seasonNumber: 6, episodeNumber: 4 };
    expect(await markNextEpisodeWatched(userId, SHOW, expected)).toBe(
      "differentEpisode",
    );
    expect(await db.select().from(episodeWatchStatus)).toHaveLength(1);
  });
});
