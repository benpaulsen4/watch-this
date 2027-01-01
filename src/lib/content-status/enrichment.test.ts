import { beforeEach, describe, expect, it, vi } from "vitest";

const rows = vi.hoisted(() => ({ statuses: [] as unknown[] }));

vi.mock("@/lib/db", () => {
  const chain: any = {
    from: () => chain,
    where: () => chain,
    limit: async () => rows.statuses,
    then: (resolve: any) => Promise.resolve(rows.statuses).then(resolve),
  };
  return { db: { select: vi.fn(() => chain), update: vi.fn(() => chain) } };
});

vi.mock("@/lib/activity/activityUtils", () => ({
  syncStatusToCollaborators: vi.fn(async () => []),
}));

vi.mock("@/lib/tmdb/client", () => ({
  tmdbClient: { getMovieDetails: vi.fn(), getTVShowDetails: vi.fn() },
}));

import { db } from "@/lib/db";
import { tmdbClient } from "@/lib/tmdb/client";

import {
  enrichAllWithContentStatus,
  enrichWithContentStatus,
  mapAllWithContentStatus,
} from "./service";

const updatedAt = new Date("2025-01-01T00:00:00Z");
const completed = {
  tmdbId: 1,
  contentType: "tv",
  status: "completed",
  // Left over from the mechanism `reopenReturnedShows` replaced.
  nextEpisodeDate: new Date("2020-01-01T00:00:00Z"),
  updatedAt,
};
const content = { tmdbId: 1, contentType: "tv", watchStatus: null } as any;

describe("adding statuses to titles", () => {
  beforeEach(() => {
    rows.statuses = [completed];
  });

  it.each([
    ["a list", async () => (await enrichAllWithContentStatus([content], "u1"))[0]],
    ["one title", () => enrichWithContentStatus(content, "u1")],
    [
      "TMDB results",
      async () =>
        (await mapAllWithContentStatus([{ id: 1, name: "Show" } as any], "u1"))[0],
    ],
  ])("reads the stored status for %s, writing nothing", async (_, read) => {
    expect(await read()).toMatchObject({
      watchStatus: "completed",
      statusUpdatedAt: updatedAt.toISOString(),
    });
    expect(tmdbClient.getTVShowDetails).not.toHaveBeenCalled();
    expect(db.update).not.toHaveBeenCalled();
  });

  it("leaves a title with no status as it was", async () => {
    rows.statuses = [];
    expect(await enrichAllWithContentStatus([content], "u1")).toEqual([content]);
  });
});
