import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../db", () => {
  const resultsQueue: any[] = [];
  const setResults = (arr: any[]) => {
    resultsQueue.length = 0;
    resultsQueue.push(...arr);
  };
  const joinCalls: Array<{ type: "left" | "inner"; table: any }> = [];
  const chain: any = {
    from: () => chain,
    leftJoin: (table: any) => {
      joinCalls.push({ type: "left", table });
      return chain;
    },
    innerJoin: (table: any) => {
      joinCalls.push({ type: "inner", table });
      return chain;
    },
    where: () => chain,
    orderBy: () => chain,
    groupBy: () => chain,
    set: () => chain,
    values: () => chain,
    limit: () => {
      const v = resultsQueue.shift();
      return Promise.resolve(v);
    },
    returning: () => {
      const v = resultsQueue.shift();
      return Promise.resolve(v);
    },
    then: (resolve: any) => {
      const v = resultsQueue.shift();
      return Promise.resolve(v).then(resolve);
    },
  };
  const db: any = {
    select: vi.fn(() => chain),
    insert: vi.fn(() => chain),
    update: vi.fn(() => chain),
    delete: vi.fn(() => chain),
  };
  (db as any).__setMockResults = setResults;
  (db as any).__getJoinCalls = () => joinCalls.slice();
  (db as any).__resetJoinCalls = () => {
    joinCalls.length = 0;
  };

  const users = {} as any;
  const lists = {} as any;
  const listCollaborators = {} as any;
  const activityFeed = {} as any;

  return {
    db,
    users,
    lists,
    listCollaborators,
    activityFeed,
  };
});

import { db, users } from "../db";
import { listActivityTimeline } from "./service";

describe("activity service", () => {
  const userId = "u1";

  beforeEach(() => {
    (db as any).__setMockResults([]);
    (db as any).__resetJoinCalls();
    vi.restoreAllMocks();
  });

  it("returns invalidCursor for bad cursor", async () => {
    const res = await listActivityTimeline(userId, {
      limit: 10,
      cursor: "not-a-date",
    });
    expect(res).toBe("invalidCursor");
  });

  it("maps activities with collaborators, hasMore and nextCursor", async () => {
    const now = new Date("2025-01-01T00:00:00Z");
    const rows = [
      {
        id: "a1",
        userId,
        activityType: "list_created",
        tmdbId: null,
        contentType: null,
        listId: "l1",
        metadata: { listName: "Favorites" },
        collaborators: ["c1"],
        isCollaborative: true,
        createdAt: now,
        username: "alice",
        userProfilePicture: null,
      },
      {
        id: "a2",
        userId,
        activityType: "list_item_added",
        tmdbId: 100,
        contentType: "movie",
        listId: "l1",
        metadata: { title: "Inception" },
        collaborators: ["c1", "c2"],
        isCollaborative: true,
        createdAt: new Date("2025-01-01T01:00:00Z"),
        username: "alice",
        userProfilePicture: null,
      },
      {
        id: "a3",
        userId,
        activityType: "status_changed",
        tmdbId: 200,
        contentType: "tv",
        listId: null,
        metadata: { title: "The Show", status: "watching" },
        collaborators: [],
        isCollaborative: false,
        createdAt: new Date("2025-01-01T02:00:00Z"),
        username: "alice",
        userProfilePicture: null,
      },
    ];

    const collaboratorUsers = [
      { id: "c1", username: "bob", profilePictureUrl: null },
      { id: "c2", username: "charlie", profilePictureUrl: null },
    ];

    (db as any).__setMockResults([rows, collaboratorUsers, []]);

    const res = await listActivityTimeline(userId, { limit: 2 });
    if (typeof res === "string") throw new Error("unexpected error");
    expect(res.activities.length).toBe(2);
    expect(res.hasMore).toBe(true);
    expect(typeof res.nextCursor).toBe("string");
    const first = res.activities[0]!;
    expect(first.id).toBe("a1");
    expect(first.user.username).toBe("alice");
    expect(first.collaborators?.[0]!.username).toBe("bob");
    expect(typeof first.createdAt).toBe("string");
  });

  // LOGIC-14
  it("emits a compound (createdAt, id) cursor so tied timestamps are not skipped", async () => {
    const tied = new Date("2025-01-01T00:00:00.000Z");
    // Batch writes land several rows in the same millisecond.
    const rows = ["a1", "a2", "a3"].map((id) => ({
      id,
      userId,
      activityType: "episode_progress",
      tmdbId: 1,
      contentType: "tv",
      listId: null,
      metadata: {},
      collaborators: [],
      isCollaborative: false,
      createdAt: tied,
      username: "alice",
      userProfilePicture: null,
    }));

    (db as any).__setMockResults([rows, []]);

    const res = await listActivityTimeline(userId, { limit: 2 });
    if (typeof res === "string") throw new Error("unexpected error");

    expect(res.hasMore).toBe(true);
    // A bare `createdAt` cursor plus a strict `lt` would skip every remaining
    // row sharing this millisecond.
    expect(res.nextCursor).toBe(`${tied.toISOString()}|a2`);
  });

  // LOGIC-14
  it("accepts a compound cursor", async () => {
    (db as any).__setMockResults([[], []]);

    const res = await listActivityTimeline(userId, {
      limit: 10,
      // `activity_feed.id` is a uuid column, so a real successor cursor carries
      // a uuid here.
      cursor: "2025-01-01T00:00:00.000Z|1e5f7a2c-9d64-4f2b-8a41-0c3b6d9e7f11",
    });

    // `new Date("2025-01-01T00:00:00.000Z|<id>")` is an Invalid Date, so the old
    // parser rejected its own successor cursor outright.
    expect(res).not.toBe("invalidCursor");
  });

  // The id half is fed straight to `lt(activityFeed.id, ...)` against a uuid
  // column, so anything that is not uuid-shaped made Postgres raise
  // `22P02 invalid input syntax for type uuid` — an unhandled 500 on an
  // endpoint that already has a working invalidCursor -> 400 path.
  it.each([
    ["2025-01-01T00:00:00.000Z|x"],
    ["2025-01-01T00:00:00.000Z|"],
    ["2025-01-01T00:00:00.000Z|'; drop table activity_feed --"],
    ["2025-01-01T00:00:00.000Z|1e5f7a2c-9d64-4f2b-8a41-0c3b6d9e7f1"],
    ["2025-01-01T00:00:00.000Z|1e5f7a2c9d644f2b8a410c3b6d9e7f11"],
  ])("rejects a compound cursor whose id half is not a uuid (%s)", async (
    cursor,
  ) => {
    (db as any).__setMockResults([[], []]);

    const res = await listActivityTimeline(userId, { limit: 10, cursor });

    expect(res).toBe("invalidCursor");
    // Rejected before any query is issued.
    expect((db.select as any).mock.calls).toHaveLength(0);
  });

  it("still accepts a legacy bare-ISO cursor", async () => {
    (db as any).__setMockResults([[], []]);

    const res = await listActivityTimeline(userId, {
      limit: 10,
      cursor: "2025-01-01T00:00:00.000Z",
    });

    expect(res).not.toBe("invalidCursor");
  });

  // DATA-11
  it("inner-joins the activity author", async () => {
    (db as any).__setMockResults([[], []]);

    await listActivityTimeline(userId, { limit: 10 });

    const joins = (db as any).__getJoinCalls() as Array<{
      type: string;
      table: any;
    }>;
    const userJoins = joins.filter((join) => join.table === users);
    expect(userJoins).toHaveLength(1);
    // `activity_feed.user_id` is NOT NULL with a cascading FK.
    expect(userJoins[0]!.type).toBe("inner");
  });
});
