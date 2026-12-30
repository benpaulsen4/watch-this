import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../db", async () => {
  // Real tables, so the captured conditions render with their column names.
  const schema =
    await vi.importActual<typeof import("../db/schema")>("../db/schema");
  const resultsQueue: any[] = [];
  const setResults = (arr: any[]) => {
    resultsQueue.length = 0;
    resultsQueue.push(...arr);
  };

  const insertCalls: Array<{ table: any; payload: any }> = [];
  const whereCalls: any[] = [];

  const chain: any = {
    from: () => chain,
    innerJoin: () => chain,
    leftJoin: () => chain,
    where: (condition: any) => {
      whereCalls.push(condition);
      return chain;
    },
    orderBy: () => chain,
    limit: () => Promise.resolve(resultsQueue.shift()),
    returning: () => Promise.resolve(resultsQueue.shift()),
    set: () => chain,
    values: (payload: any) => {
      insertCalls.push({ table: (chain as any).__currentInsertTable, payload });
      return chain;
    },
    then: (resolve: any) => Promise.resolve(resultsQueue.shift()).then(resolve),
  };

  const db: any = {
    select: vi.fn(() => chain),
    insert: vi.fn((table: any) => {
      (chain as any).__currentInsertTable = table;
      return chain;
    }),
    update: vi.fn(() => chain),
    delete: vi.fn(() => chain),
  };
  (db as any).__setMockResults = setResults;
  (db as any).__getInsertCalls = () => insertCalls.slice();
  (db as any).__getWhereCalls = () => whereCalls.slice();
  (db as any).__resetInserts = () => {
    insertCalls.length = 0;
    whereCalls.length = 0;
  };

  return { ...schema, db };
});

vi.mock("../tmdb/client", () => {
  return {
    tmdbClient: {
      getTVShowDetails: vi.fn(async (id: number) => {
        if (id === 999) throw new Error("tmdb error");
        return { id, name: `Show-${id}` };
      }),
    },
  };
});

// Mock cache-utils to avoid relying on tmdbCache table and complex DB chains
vi.mock("../tmdb/cache-utils", async () => {
  const { tmdbClient } = await import("../tmdb/client");
  return {
    getAllCachedContent: vi.fn(
      async (toFetch: Array<{ tmdbId: number }>, _userId: string) => {
        const results: any[] = [];
        for (const item of toFetch) {
          try {
            const details = await tmdbClient.getTVShowDetails(item.tmdbId);
            results.push({ tmdbId: item.tmdbId, title: details.name });
          } catch {
            results.push({ tmdbId: item.tmdbId, title: null });
          }
        }
        return results;
      }
    ),
    getCachedContent: vi.fn(async (tmdbId: number) => {
      try {
        const details = await tmdbClient.getTVShowDetails(tmdbId);
        return { tmdbId, title: details.name } as any;
      } catch {
        return { tmdbId, title: null } as any;
      }
    }),
  };
});

import { db } from "../db";
import { tmdbClient } from "../tmdb/client";
import { createSchedule, deleteSchedules, listSchedules } from "./service";

describe("schedules service", () => {
  const userId = "user-1";
  const now = new Date("2025-01-01T00:00:00Z");

  beforeEach(() => {
    (db as any).__setMockResults([]);
    (db as any).__resetInserts();
    vi.clearAllMocks();
  });

  it("listSchedules groups by day and resolves titles", async () => {
    const rows = [
      { id: "a", userId, tmdbId: 1, dayOfWeek: 1, createdAt: now },
      { id: "b", userId, tmdbId: 2, dayOfWeek: 1, createdAt: now },
      { id: "c", userId, tmdbId: 3, dayOfWeek: 2, createdAt: now },
      { id: "d", userId, tmdbId: 999, dayOfWeek: 2, createdAt: now },
    ];
    (db as any).__setMockResults([rows]);

    const res = await listSchedules(userId);
    expect(res.totalShows).toBe(4);
    expect(res.schedules[1]!.length).toBe(2);
    expect(res.schedules[2]!.length).toBe(2);
    expect(res.schedules[1]![0]!.title).toBe("Show-1");
    expect(res.schedules[2]![1]!.title).toBeNull();
  });

  // LOGIC-05: `schedulesByDay` is pre-seeded with keys 0-6 only. An import
  // could historically write dayOfWeek 9, and `schedulesByDay[9].push(...)`
  // then threw "Cannot read properties of undefined" on every subsequent
  // GET /api/schedules -- permanently breaking the page for that user, with no
  // in-app way to delete the offending row because the UI could not render.
  it("skips out-of-range day keys instead of throwing (LOGIC-05)", async () => {
    const rows = [
      { id: "ok", userId, tmdbId: 1, dayOfWeek: 3, createdAt: now },
      { id: "bad-high", userId, tmdbId: 2, dayOfWeek: 9, createdAt: now },
      { id: "bad-low", userId, tmdbId: 3, dayOfWeek: -1, createdAt: now },
    ];
    (db as any).__setMockResults([rows]);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await listSchedules(userId);

    // The good row still renders; the bad rows are dropped, not fatal.
    expect(res.schedules[3]).toHaveLength(1);
    expect(res.schedules[3]![0]!.id).toBe("ok");
    expect(Object.keys(res.schedules).sort()).toEqual([
      "0",
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
    ]);
    expect(errorSpy).toHaveBeenCalledTimes(2);
    errorSpy.mockRestore();
  });

  it("createSchedule returns notFound when show not in library", async () => {
    const contentMissing: any[] = [];
    (db as any).__setMockResults([contentMissing]);
    const res = await createSchedule(userId, { tmdbId: 10, dayOfWeek: 3 });
    expect(res).toBe("notFound");
  });

  it("createSchedule enforces valid status", async () => {
    const contentStatus = [{ status: "completed" }];
    (db as any).__setMockResults([contentStatus]);
    const res = await createSchedule(userId, { tmdbId: 10, dayOfWeek: 3 });
    expect(res).toBe("invalidStatus");
  });

  it("createSchedule prevents duplicates", async () => {
    const contentStatus = [{ status: "watching" }];
    const existing = [{}];
    (db as any).__setMockResults([contentStatus, existing]);
    const res = await createSchedule(userId, { tmdbId: 10, dayOfWeek: 3 });
    expect(res).toBe("duplicate");
  });

  it("createSchedule inserts and returns ScheduleItem with title", async () => {
    const contentStatus = [{ status: "watching" }];
    const none: any[] = [];
    const inserted = [
      { id: "sch-1", userId, tmdbId: 10, dayOfWeek: 3, createdAt: now },
    ];
    (db as any).__setMockResults([contentStatus, none, inserted, []]);
    const res = await createSchedule(userId, { tmdbId: 10, dayOfWeek: 3 });
    if (typeof res === "string") throw new Error("unexpected error");
    expect(res.id).toBe("sch-1");
    expect(res.tmdbId).toBe(10);
    expect(typeof res.createdAt).toBe("string");
    expect(res.title).toBe("Show-10");
    expect((tmdbClient.getTVShowDetails as any).mock.calls.length).toBe(1);
  });

  it("createSchedule syncs schedule to collaborators on sync-enabled lists", async () => {
    const contentStatus = [{ status: "watching" }];
    const none: any[] = [];
    const inserted = [
      { id: "sch-1", userId, tmdbId: 10, dayOfWeek: 3, createdAt: now },
    ];

    const syncEnabledLists = [{ listId: "list-1", ownerId: "owner-1" }];
    const collaborators = [{ userId: "collab-1" }];

    const collabStatus = [{ status: "watching" }];
    const ownerStatus = [{ status: "planning" }];

    (db as any).__setMockResults([
      contentStatus,
      none,
      inserted,
      syncEnabledLists,
      collaborators,
      collabStatus,
      none,
      undefined,
      ownerStatus,
      none,
      undefined,
    ]);

    const res = await createSchedule(userId, { tmdbId: 10, dayOfWeek: 3 });
    if (typeof res === "string") throw new Error("unexpected error");

    const insertCalls = (db as any).__getInsertCalls() as Array<{
      table: any;
      payload: any;
    }>;

    const { showSchedules } = await import("../db");
    const showSchedulePayloads = insertCalls
      .filter((c) => c.table === showSchedules)
      .map((c) => c.payload);

    expect(showSchedulePayloads).toEqual(
      expect.arrayContaining([
        { userId, tmdbId: 10, dayOfWeek: 3 },
        { userId: "collab-1", tmdbId: 10, dayOfWeek: 3 },
        { userId: "owner-1", tmdbId: 10, dayOfWeek: 3 },
      ])
    );
  });

  it("createSchedule does not sync schedule to completed/dropped collaborators", async () => {
    const contentStatus = [{ status: "watching" }];
    const none: any[] = [];
    const inserted = [
      { id: "sch-1", userId, tmdbId: 10, dayOfWeek: 3, createdAt: now },
    ];

    const syncEnabledLists = [{ listId: "list-1", ownerId: "owner-1" }];
    const collaborators = [{ userId: "collab-1" }];

    const collabStatus = [{ status: "completed" }];
    const ownerStatus = [{ status: "watching" }];

    (db as any).__setMockResults([
      contentStatus,
      none,
      inserted,
      syncEnabledLists,
      collaborators,
      collabStatus,
      ownerStatus,
      none,
      undefined,
    ]);

    const res = await createSchedule(userId, { tmdbId: 10, dayOfWeek: 3 });
    if (typeof res === "string") throw new Error("unexpected error");

    const insertCalls = (db as any).__getInsertCalls() as Array<{
      table: any;
      payload: any;
    }>;

    const { showSchedules } = await import("../db");
    const showSchedulePayloads = insertCalls
      .filter((c) => c.table === showSchedules)
      .map((c) => c.payload);

    expect(showSchedulePayloads).toEqual(
      expect.arrayContaining([
        { userId, tmdbId: 10, dayOfWeek: 3 },
        { userId: "owner-1", tmdbId: 10, dayOfWeek: 3 },
      ])
    );
    expect(showSchedulePayloads).not.toContainEqual({
      userId: "collab-1",
      tmdbId: 10,
      dayOfWeek: 3,
    });
  });

  it("createSchedule creates missing collaborator status before syncing schedule", async () => {
    const contentStatus = [{ status: "watching" }];
    const none: any[] = [];
    const inserted = [
      { id: "sch-1", userId, tmdbId: 10, dayOfWeek: 3, createdAt: now },
    ];

    const syncEnabledLists = [{ listId: "list-1", ownerId: "owner-1" }];
    const collaborators = [{ userId: "collab-1" }];

    const missingStatus: any[] = [];
    const createdStatus = [{ status: "planning" }];
    const ownerStatus = [{ status: "watching" }];

    (db as any).__setMockResults([
      contentStatus,
      none,
      inserted,
      syncEnabledLists,
      collaborators,
      missingStatus,
      undefined,
      createdStatus,
      none,
      undefined,
      ownerStatus,
      none,
      undefined,
    ]);

    const res = await createSchedule(userId, { tmdbId: 10, dayOfWeek: 3 });
    if (typeof res === "string") throw new Error("unexpected error");

    const insertCalls = (db as any).__getInsertCalls() as Array<{
      table: any;
      payload: any;
    }>;

    const { showSchedules, userContentStatus } = await import("../db");
    expect(
      insertCalls.some(
        (c) =>
          c.table === userContentStatus &&
          c.payload.userId === "collab-1" &&
          c.payload.tmdbId === 10 &&
          c.payload.contentType === "tv"
      )
    ).toBe(true);

    expect(
      insertCalls.some(
        (c) =>
          c.table === showSchedules &&
          c.payload.userId === "collab-1" &&
          c.payload.tmdbId === 10 &&
          c.payload.dayOfWeek === 3
      )
    ).toBe(true);
  });

  it("deleteSchedules returns notFound when none deleted", async () => {
    const none: any[] = [];
    (db as any).__setMockResults([none]);
    const res = await deleteSchedules(userId, 10, 3);
    expect(res).toBe("notFound");
  });

  it("deleteSchedules returns message and deleted rows", async () => {
    const deleted = [
      { id: "x", userId, tmdbId: 10, dayOfWeek: 3, createdAt: now },
      { id: "y", userId, tmdbId: 10, dayOfWeek: 4, createdAt: now },
    ];
    (db as any).__setMockResults([deleted, []]);
    const res = await deleteSchedules(userId, 10);
    if (typeof res === "string") throw new Error("unexpected error");
    expect(res.message).toMatch(/Removed 2 schedule/);
    expect(res.deletedSchedules[0]!.id).toBe("x");
    expect(typeof res.deletedSchedules[0]!.createdAt).toBe("string");
  });

  it("deleteSchedules syncs deletions to collaborators on sync-enabled lists", async () => {
    const deleted = [
      { id: "x", userId, tmdbId: 10, dayOfWeek: 3, createdAt: now },
    ];
    const syncEnabledLists = [{ listId: "list-1", ownerId: "owner-1" }];
    const collaborators = [{ userId: "collab-1" }];

    (db as any).__setMockResults([
      deleted,
      syncEnabledLists,
      collaborators,
      undefined,
      undefined,
    ]);

    const res = await deleteSchedules(userId, 10, 3);
    if (typeof res === "string") throw new Error("unexpected error");

    expect((db as any).delete.mock.calls.length).toBeGreaterThanOrEqual(3);
  });

  // Someone who can only view receives synced changes but never causes them.
  it.each<[string, any[], () => Promise<unknown>]>([
    [
      "createSchedule",
      [
        [{ status: "watching" }],
        [],
        [{ id: "sch-1", userId, tmdbId: 10, dayOfWeek: 3, createdAt: now }],
        [],
      ],
      () => createSchedule(userId, { tmdbId: 10, dayOfWeek: 3 }),
    ],
    [
      "deleteSchedules",
      [[{ id: "x", userId, tmdbId: 10, dayOfWeek: 3, createdAt: now }], []],
      () => deleteSchedules(userId, 10, 3),
    ],
  ])(
    "%s syncs only lists the user owns or can edit",
    async (_name, results, run) => {
      (db as any).__setMockResults(results);
      await run();

      const condition = (db as any).__getWhereCalls().at(-1);
      const query = new PgDialect().sqlToQuery(condition);
      expect(query.sql).toBe(
        '("lists"."sync_watch_status" = $1 and "list_items"."tmdb_id" = $2 and "list_items"."content_type" = $3 and ("lists"."owner_id" = $4 or ("list_collaborators"."user_id" = $5 and "list_collaborators"."permission_level" = $6)))'
      );
      expect(query.params).toEqual([
        true,
        10,
        "tv",
        userId,
        userId,
        "collaborator",
      ]);
    }
  );
});
