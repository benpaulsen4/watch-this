import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../db", () => {
  const resultsQueue: any[] = [];
  const setResults = (arr: any[]) => {
    resultsQueue.length = 0;
    resultsQueue.push(...arr);
  };

  const insertCalls: Array<{ table: any; payload: any }> = [];
  const whereCalls: any[] = [];
  const leftJoinCalls: any[] = [];

  const chain: any = {
    from: () => chain,
    innerJoin: () => chain,
    leftJoin: (table: any) => {
      leftJoinCalls.push(table);
      return chain;
    },
    where: (condition: any) => {
      whereCalls.push(condition);
      return chain;
    },
    groupBy: () => Promise.resolve(resultsQueue.shift()),
    orderBy: () => Promise.resolve(resultsQueue.shift()),
    limit: () => Promise.resolve(resultsQueue.shift()),
    returning: () => Promise.resolve(resultsQueue.shift()),
    onConflictDoNothing: () => chain,
    // Subquery alias used by the DATA-06 windowed poster query. Returns a
    // proxy so `ranked.<column>` references resolve to something inert.
    as: (name: string) =>
      new Proxy(
        {},
        {
          get: (_t, prop) =>
            prop === "then" ? undefined : `${name}.${String(prop)}`,
        }
      ),
    set: () => chain,
    values: (payload: any) => {
      insertCalls.push({ table: (chain as any).__currentInsertTable, payload });
      return chain;
    },
    $dynamic: () => chain,
    then: (resolve: any) => Promise.resolve(resultsQueue.shift()).then(resolve),
  };

  const db: any = {
    select: vi.fn(() => chain),
    insert: vi.fn((table: any) => {
      (chain as any).__currentInsertTable = table;
      // Lets a test make only the activity_feed write fail, so best-effort vs
      // strict activity handling can be told apart.
      if (table === activityFeed && (db as any).__activityInsertShouldFail) {
        return {
          values: (payload: any) => {
            insertCalls.push({ table, payload });
            return Promise.reject(new Error("activity insert failed"));
          },
        };
      }
      return chain;
    }),
    update: vi.fn(() => chain),
    delete: vi.fn(() => chain),
    // DATA-07: run the callback against the same chain so transactional writes
    // are recorded exactly like non-transactional ones. `__setThrowInTx` makes
    // the transaction body reject so rollback behaviour can be asserted.
    transaction: vi.fn(async (fn: any) => {
      const result = await fn(db);
      if ((db as any).__txShouldFail) {
        throw new Error("transaction rolled back");
      }
      return result;
    }),
  };
  (db as any).__setMockResults = setResults;
  (db as any).__getInsertCalls = () => insertCalls.slice();
  (db as any).__getWhereCalls = () => whereCalls.slice();
  (db as any).__getLeftJoinCalls = () => leftJoinCalls.slice();
  (db as any).__resetInserts = () => {
    insertCalls.length = 0;
    whereCalls.length = 0;
    leftJoinCalls.length = 0;
    (db as any).__txShouldFail = false;
    (db as any).__activityInsertShouldFail = false;
    db.select.mockClear();
    db.insert.mockClear();
    db.delete.mockClear();
    db.transaction.mockClear();
  };
  (db as any).__setTxShouldFail = (v: boolean) => {
    (db as any).__txShouldFail = v;
  };
  (db as any).__setActivityInsertShouldFail = (v: boolean) => {
    (db as any).__activityInsertShouldFail = v;
  };

  const lists = {} as any;
  const listItems = {} as any;
  const listCollaborators = {} as any;
  const listInvites = {} as any;
  const users = {} as any;
  const activityFeed = {} as any;
  const userContentStatus = {} as any;

  const ActivityType = {
    LIST_CREATED: "LIST_CREATED",
    LIST_UPDATED: "LIST_UPDATED",
    LIST_DELETED: "LIST_DELETED",
    LIST_ITEM_ADDED: "LIST_ITEM_ADDED",
    LIST_ITEM_REMOVED: "LIST_ITEM_REMOVED",
    COLLABORATOR_ADDED: "COLLABORATOR_ADDED",
    COLLABORATOR_REMOVED: "COLLABORATOR_REMOVED",
  } as const;

  const PermissionLevelEnum = {
    COLLABORATOR: "collaborator",
    VIEWER: "viewer",
  } as const;
  const PermissionLevel = PermissionLevelEnum;

  const NewList = {} as any;

  return {
    db,
    lists,
    listItems,
    listCollaborators,
    listInvites,
    users,
    activityFeed,
    userContentStatus,
    ActivityType,
    PermissionLevel,
    PermissionLevelEnum,
    NewList,
  };
});

vi.mock("../tmdb/client", () => {
  return {
    tmdbClient: {
      getMovieDetails: vi.fn(async (id: number) => ({ id, title: "Movie" })),
      getTVShowDetails: vi.fn(async (id: number) => ({ id, name: "Show" })),
    },
  };
});

// Mock cache-utils used by getListItems and listLists
vi.mock("../tmdb/cache-utils", () => {
  return {
    getAllCachedContent: vi.fn(
      async (
        items: Array<{ tmdbId: number; contentType: string }>,
        _userId: string
      ) => {
        return items.map((item) => {
          const title =
            item.contentType === "movie" ? "Movie" : `Show-${item.tmdbId}`;
          // Provide deterministic posterPath values for specific tmdbIds used in tests
          let posterPath: string | null = null;
          if (item.tmdbId === 1) posterPath = "/p1.jpg";
          else if (item.tmdbId === 2) posterPath = "/p2.jpg";
          else if (item.tmdbId === 3) posterPath = "/q1.jpg";
          return {
            tmdbId: item.tmdbId,
            contentType: item.contentType,
            title,
            posterPath,
            releaseDate: new Date("2025-01-01T00:00:00Z").toISOString(),
            voteAverage: 0,
            voteCount: 0,
            popularity: 0,
            genreIds: [],
            adult: null,
            watchStatus: null,
            statusUpdatedAt: null,
          };
        });
      }
    ),
    addToCache: vi.fn(async (tmdbId: number, contentType: string) => {
      return {
        tmdbId,
        contentType,
        title: contentType === "movie" ? "Movie" : `Show-${tmdbId}`,
        posterPath: null,
        releaseDate: new Date("2025-01-01T00:00:00Z").toISOString(),
        voteAverage: 0,
        voteCount: 0,
        popularity: 0,
        genreIds: [],
        adult: null,
        watchStatus: null,
        statusUpdatedAt: null,
      };
    }),
    getCachedContent: vi.fn(async (tmdbId: number, contentType: string) => {
      return {
        tmdbId,
        contentType,
        title: contentType === "movie" ? "Movie" : `Show-${tmdbId}`,
        posterPath: null,
        releaseDate: new Date("2025-01-01T00:00:00Z").toISOString(),
        voteAverage: 0,
        voteCount: 0,
        popularity: 0,
        genreIds: [],
        adult: null,
        watchStatus: null,
        statusUpdatedAt: null,
      };
    }),
  };
});

vi.mock("../tmdb/contentUtils", () => {
  return {
    enrichWithContentStatus: vi.fn(async (item: any) => item),
  };
});

import {
  activityFeed,
  ActivityType,
  db,
  listInvites,
  listItems,
  lists,
} from "../db";
import {
  createList,
  createListCollaborator,
  createListItem,
  deleteList,
  deleteListCollaborator,
  deleteListItem,
  getList,
  getListItems,
  listArchivedLists,
  listListCollaborators,
  listLists,
  updateList,
  updateListCollaborator,
} from "./service";

describe("lists service", () => {
  const userId = "user-1";
  const now = new Date("2025-01-01T00:00:00Z");

  beforeEach(() => {
    (db as any).__setMockResults([]);
    (db as any).__resetInserts();
  });

  it("createList returns created list with counts", async () => {
    const newList = {
      id: "list-1",
      ownerId: userId,
      name: "My List",
      description: null,
      listType: "mixed",
      isPublic: false,
      syncWatchStatus: false,
      createdAt: now,
      updatedAt: now,
    };
    (db as any).__setMockResults([[newList]]);

    const result = await createList(userId, { name: "My List" });
    expect(result.id).toBe("list-1");
    expect(result.itemCount).toBe(0);
    expect(result.collaborators).toBe(0);

    const inserts = (db as any).__getInsertCalls();
    const activity = inserts.find((c: any) => c.table === activityFeed);
    expect(activity.payload.activityType).toBe(ActivityType.LIST_CREATED);
    expect(activity.payload.listId).toBe("list-1");
  });

  it("updateList returns notFound when list missing", async () => {
    (db as any).__setMockResults([[]]);
    const result = await updateList(userId, "missing", { name: "X" });
    expect(result).toBe("notFound");
  });

  // The ownership read and the UPDATE are separate statements, so a concurrent
  // deleteList lands in between and the UPDATE matches nothing. Before
  // noUncheckedIndexedAccess this dereferenced undefined and threw a 500.
  it("updateList returns notFound when the list is deleted mid-request", async () => {
    (db as any).__setMockResults([
      // Ownership check passes...
      [{ ownerId: userId }],
      // ...then the UPDATE matches nothing.
      [],
    ]);

    const result = await updateList(userId, "list-vanished", { name: "X" });

    expect(result).toBe("notFound");
  });

  it("updateList returns updated list with counts", async () => {
    const existing = [{ ownerId: userId }];
    const updated = [
      {
        id: "list-2",
        ownerId: userId,
        name: "Updated",
        description: null,
        listType: "movies",
        isPublic: true,
        syncWatchStatus: true,
        createdAt: now,
        updatedAt: now,
      },
    ];
    const itemCount = [{ count: 3 }];
    const collabCount = [{ count: 2 }];
    (db as any).__setMockResults([existing, updated, itemCount, collabCount]);

    const result = await updateList(userId, "list-2", { name: "Updated" });
    if (typeof result === "string") throw new Error("unexpected error");
    expect(result.name).toBe("Updated");
    expect(result.itemCount).toBe(3);
    expect(result.collaborators).toBe(2);

    const inserts = (db as any).__getInsertCalls();
    const activity = inserts.find((c: any) => c.table === activityFeed);
    expect(activity.payload.activityType).toBe(ActivityType.LIST_UPDATED);
    expect(activity.payload.listId).toBe("list-2");
  });

  describe.each<[string, () => Promise<unknown>]>([
    ["updateList", () => updateList(userId, "list-3", { name: "X" })],
    ["deleteList", () => deleteList(userId, "list-3")],
    [
      "createListCollaborator",
      () =>
        createListCollaborator(userId, "list-3", {
          username: "bob",
          permissionLevel: "viewer",
        }),
    ],
    [
      "updateListCollaborator",
      () =>
        updateListCollaborator(userId, "list-3", "u3", {
          permissionLevel: "viewer",
        }),
    ],
    [
      "deleteListCollaborator",
      () => deleteListCollaborator(userId, "list-3", "u3"),
    ],
  ])("%s refuses someone who is not the owner", (_name, run) => {
    // A private list must look the same as a missing one to a stranger.
    it.each<[string, boolean, object[], string]>([
      ["a stranger on a private list", false, [], "notFound"],
      [
        "a member who can edit",
        false,
        [{ permissionLevel: "collaborator" }],
        "forbidden",
      ],
      [
        "a member who can view",
        false,
        [{ permissionLevel: "viewer" }],
        "forbidden",
      ],
      ["a visitor to a public list", true, [], "forbidden"],
    ])("%s", async (_who, isPublic, membership, expected) => {
      const list = { ownerId: "owner-2", name: "List", listType: "mixed" };
      (db as any).__setMockResults([
        [list],
        [{ ownerId: "owner-2", isPublic }],
        membership,
      ]);
      (db as any).update.mockClear();

      await expect(run()).resolves.toBe(expected);
      expect((db as any).update).not.toHaveBeenCalled();
      expect((db as any).delete).not.toHaveBeenCalled();
      expect((db as any).insert).not.toHaveBeenCalled();
    });
  });

  it("deleteList returns success for owner", async () => {
    (db as any).__setMockResults([
      [{ ownerId: userId, name: "N", listType: "mixed" }],
      undefined,
    ]);
    const result = await deleteList(userId, "list-3");
    if (typeof result === "string") throw new Error("unexpected error");
    expect(result.message).toMatch(/deleted successfully/i);

    const inserts = (db as any).__getInsertCalls();
    const activity = inserts.find((c: any) => c.table === activityFeed);
    expect(activity.payload.activityType).toBe(ActivityType.LIST_DELETED);
    expect(activity.payload.metadata.listName).toBe("N");
  });

  // DATA-07(b): the delete and its audit entry commit together. Previously the
  // activity insert sat in a swallowing try/catch *after* a committed delete,
  // so a destructive action could lose its audit record with no signal.
  it("deleteList performs the delete and the audit write in one transaction", async () => {
    (db as any).__setMockResults([
      [{ ownerId: userId, name: "N", listType: "mixed" }],
      undefined,
    ]);
    await deleteList(userId, "list-3");
    expect((db as any).transaction).toHaveBeenCalledTimes(1);
  });

  it("deleteList surfaces a failed audit write instead of silently swallowing it", async () => {
    (db as any).__setMockResults([
      [{ ownerId: userId, name: "N", listType: "mixed" }],
      undefined,
    ]);
    (db as any).__setTxShouldFail(true);
    await expect(deleteList(userId, "list-3")).rejects.toThrow(
      /transaction rolled back/
    );
    (db as any).__setTxShouldFail(false);
  });

  it("deleteList deletes the list's invites before the list", async () => {
    (db as any).__setMockResults([
      [{ ownerId: userId, name: "N", listType: "mixed" }],
    ]);
    await deleteList(userId, "list-3");

    // The mock tables are all {}, so only identity tells them apart.
    const deleted = (db as any).delete.mock.calls.map(([table]: any) => table);
    expect(deleted).toHaveLength(2);
    expect(deleted[0]).toBe(listInvites);
    expect(deleted[1]).toBe(lists);
    const invitesCondition = (db as any).__getWhereCalls()[1];
    expect(new PgDialect().sqlToQuery(invitesCondition).params).toEqual([
      "list-3",
    ]);
  });

  it("createListItem enforces listType", async () => {
    const listData = [{ ownerId: userId, listType: "movies", name: "L" }];
    (db as any).__setMockResults([listData]);
    const res = await createListItem(userId, "list-4", {
      tmdbId: 1,
      contentType: "tv",
    });
    expect(res).toBe("invalidType");
  });

  it("createListItem denies viewer collaborators", async () => {
    const listData = [{ ownerId: "owner-2", listType: "mixed", name: "L" }];
    const collaborator = [{ permissionLevel: "viewer" }];
    (db as any).__setMockResults([listData, collaborator]);
    const res = await createListItem(userId, "list-4", {
      tmdbId: 1,
      contentType: "movie",
    });
    expect(res).toBe("notFound");
  });

  // DATA-07(c): conflict is now decided by the database. An insert that returns
  // no row means another writer won the race; the old check-then-insert let
  // concurrent adds through the existence check and 500'd on the constraint.
  it("createListItem returns conflict when the insert returns no row", async () => {
    const listData = [{ ownerId: userId, listType: "mixed", name: "L" }];
    const insertLostRace: any[] = [];
    (db as any).__setMockResults([listData, insertLostRace]);
    const res = await createListItem(userId, "list-4", {
      tmdbId: 1,
      contentType: "movie",
    });
    expect(res).toBe("conflict");

    // The conflict path must not emit a spurious "item added" activity entry.
    const inserts = (db as any).__getInsertCalls();
    expect(inserts.find((c: any) => c.table === activityFeed)).toBeUndefined();
  });

  it("createListItem uses onConflictDoNothing rather than a pre-check select (DATA-07c)", async () => {
    const listData = [{ ownerId: userId, listType: "mixed", name: "L" }];
    const inserted = [
      { id: "item-9", tmdbId: 5, contentType: "movie", createdAt: now },
    ];
    (db as any).__setMockResults([listData, inserted]);
    (db as any).select.mockClear();

    const res = await createListItem(userId, "list-4", {
      tmdbId: 5,
      contentType: "movie",
    });

    expect(typeof res).not.toBe("string");
    // Only the list-ownership lookup. No separate "does this item exist" read.
    expect((db as any).select).toHaveBeenCalledTimes(1);
    // The item insert stands alone: its activity entry is best-effort, so there
    // is nothing left to make atomic and no transaction to open. See the rule
    // comment in `createListItem`.
    expect((db as any).transaction).not.toHaveBeenCalled();
  });

  // Adding to a list is not a destructive action, so its feed entry must never
  // be able to fail it. Previously the item insert and the activity insert
  // shared a transaction, which meant a broken activity_feed write rolled the
  // user's "add to list" back.
  it("createListItem still succeeds when the activity write fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const listData = [{ ownerId: userId, listType: "mixed", name: "L" }];
    const inserted = [
      { id: "item-7", tmdbId: 77, contentType: "movie", createdAt: now },
    ];
    (db as any).__setMockResults([listData, inserted]);
    (db as any).__setActivityInsertShouldFail(true);

    const res = await createListItem(userId, "list-4", {
      tmdbId: 77,
      contentType: "movie",
    });

    if (typeof res === "string") throw new Error("expected the add to succeed");
    expect(res.id).toBe("item-7");
    // The failure is logged, not surfaced.
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  // Deleting a list IS destructive, so the asymmetry is deliberate: its audit
  // entry stays strict and a failed write rolls the delete back. This locks in
  // both halves of the rule so neither is "unified" away later.
  it("deleteList keeps its audit write strict while createListItem does not", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    (db as any).__setMockResults([
      [{ ownerId: userId, name: "N", listType: "mixed" }],
      undefined,
    ]);
    (db as any).__setTxShouldFail(true);
    await expect(deleteList(userId, "list-3")).rejects.toThrow();

    (db as any).__resetInserts();
    (db as any).__setMockResults([
      [{ ownerId: userId, listType: "mixed", name: "L" }],
      [{ id: "item-8", tmdbId: 88, contentType: "movie", createdAt: now }],
    ]);
    (db as any).__setActivityInsertShouldFail(true);
    await expect(
      createListItem(userId, "list-4", { tmdbId: 88, contentType: "movie" })
    ).resolves.toMatchObject({ id: "item-8" });

    errorSpy.mockRestore();
  });

  // The conflict path must not do the TMDB round-trip *after* learning it is a
  // conflict, and the happy path must warm the cache before the row exists --
  // a row whose content cannot be resolved makes the whole list unreadable.
  it("createListItem warms the cache before the row exists", async () => {
    const { addToCache } = await import("../tmdb/cache-utils");
    const listData = [{ ownerId: userId, listType: "mixed", name: "L" }];
    const inserted = [
      { id: "item-6", tmdbId: 66, contentType: "movie", createdAt: now },
    ];
    (db as any).__setMockResults([listData, inserted]);
    (addToCache as any).mockClear();

    const order: string[] = [];
    (addToCache as any).mockImplementationOnce(async (tmdbId: number) => {
      order.push("addToCache");
      return {
        tmdbId,
        contentType: "movie",
        title: "Movie",
        posterPath: null,
      };
    });
    const insertSpy = (db as any).insert as any;
    const originalInsert = insertSpy.getMockImplementation();
    insertSpy.mockImplementation((table: any) => {
      if (table === listItems) order.push("insert");
      return originalInsert(table);
    });

    const res = await createListItem(userId, "list-4", {
      tmdbId: 66,
      contentType: "movie",
    });
    insertSpy.mockImplementation(originalInsert);

    expect(typeof res).not.toBe("string");
    expect(order).toEqual(["addToCache", "insert"]);
  });

  it("createListItem inserts and returns item row", async () => {
    const listData = [{ ownerId: userId, listType: "mixed", name: "L" }];
    const inserted = [
      {
        id: "item-2",
        tmdbId: 10,
        contentType: "movie",
        title: "Title",
        posterPath: null,
        createdAt: now,
      },
    ];
    (db as any).__setMockResults([listData, inserted]);
    const res = await createListItem(userId, "list-4", {
      tmdbId: 10,
      contentType: "movie",
    });
    if (typeof res === "string") throw new Error("unexpected error");
    expect(res.id).toBe("item-2");
    expect(res.tmdbId).toBe(10);
    expect(res.contentType).toBe("movie");

    const inserts = (db as any).__getInsertCalls();
    const activity = inserts.find((c: any) => c.table === activityFeed);
    expect(activity.payload.activityType).toBe(ActivityType.LIST_ITEM_ADDED);
    expect(activity.payload.listId).toBe("list-4");
    expect(activity.payload.tmdbId).toBe(10);
  });

  it("deleteListItem returns notFound when item missing", async () => {
    const access = [{ ownerId: userId }];
    const notFound: any[] = [];
    (db as any).__setMockResults([access, notFound]);
    const res = await deleteListItem(userId, "list-5", "missing");
    expect(res).toBe("notFound");
  });

  it("deleteListItem denies viewer collaborators", async () => {
    const access = [{ ownerId: "owner-2" }];
    const collaborator = [{ permissionLevel: "viewer" }];
    (db as any).__setMockResults([access, collaborator]);
    const res = await deleteListItem(userId, "list-5", "item-3");
    expect(res).toBe("notFound");
  });

  it("deleteListItem returns success when deleted", async () => {
    const access = [{ ownerId: userId }];
    const existing = [
      {
        id: "item-3",
        tmdbId: 11,
        contentType: "tv",
        title: "T",
        posterPath: null,
      },
    ];
    (db as any).__setMockResults([access, existing, undefined]);
    const res = await deleteListItem(userId, "list-5", "item-3");
    if (typeof res === "string") throw new Error("unexpected error");
    expect(res.message).toMatch(/removed/i);

    const inserts = (db as any).__getInsertCalls();
    const activity = inserts.find((c: any) => c.table === activityFeed);
    expect(activity.payload.activityType).toBe(ActivityType.LIST_ITEM_REMOVED);
    expect(activity.payload.listId).toBe("list-5");
    expect(activity.payload.tmdbId).toBe(11);
  });

  it("listListCollaborators hides members from a visitor to a public list", async () => {
    (db as any).__setMockResults([[{ ownerId: "owner-2", isPublic: true }], []]);
    const res = await listListCollaborators(userId, "list-6");
    expect(res).toBe("notFound");
  });

  it("listListCollaborators is readable by a member who can only view", async () => {
    (db as any).__setMockResults([
      [{ ownerId: "owner-2", isPublic: false }],
      [{ permissionLevel: "viewer" }],
      [],
    ]);
    const res = await listListCollaborators(userId, "list-6");
    expect(res).toEqual({ collaborators: [] });
  });

  it("listListCollaborators returns collaborators", async () => {
    const listRow = [{ id: "list-6", ownerId: userId }];
    const collabRows = [
      {
        id: "c1",
        userId: "u2",
        username: "alice",
        profilePictureUrl: null,
        permissionLevel: "collaborator",
        createdAt: now,
      },
    ];
    (db as any).__setMockResults([listRow, collabRows]);
    const res = await listListCollaborators(userId, "list-6");
    if (typeof res === "string") throw new Error("unexpected error");
    expect(res.collaborators[0]!.username).toBe("alice");
  });

  it("createListCollaborator returns success", async () => {
    const listRow = [{ ownerId: userId, name: "List" }];
    const targetUser = [{ id: "u2", username: "bob", profilePictureUrl: null }];
    const none: any[] = [];
    const inserted = [
      {
        id: "c2",
        userId: "u2",
        permissionLevel: "collaborator",
        createdAt: now,
      },
    ];
    (db as any).__setMockResults([listRow, targetUser, none, inserted]);
    const res = await createListCollaborator(userId, "list-7", {
      username: "bob",
      permissionLevel: "collaborator" as any,
    });
    if (typeof res === "string") throw new Error("unexpected error");
    expect(res.collaborator.userId).toBe("u2");

    const inserts = (db as any).__getInsertCalls();
    const activity = inserts.find((c: any) => c.table === activityFeed);
    expect(activity.payload.activityType).toBe(ActivityType.COLLABORATOR_ADDED);
    expect(activity.payload.listId).toBe("list-7");
    expect(activity.payload.metadata.collaboratorUsername).toBe("bob");
  });

  it("createListCollaborator returns conflict when an invite wins the race", async () => {
    const skipOnConflict = vi.spyOn(
      (db as any).select(),
      "onConflictDoNothing"
    );
    (db as any).__setMockResults([
      [{ ownerId: userId, name: "List" }],
      [{ id: "u2", username: "bob", profilePictureUrl: null }],
      [],
      [],
    ]);

    const res = await createListCollaborator(userId, "list-7", {
      username: "bob",
      permissionLevel: "collaborator" as any,
    });

    expect(res).toBe("conflict");
    expect(skipOnConflict).toHaveBeenCalled();
    expect((db as any).__getInsertCalls()).toHaveLength(1);
    skipOnConflict.mockRestore();
  });

  it("updateListCollaborator returns notFound when collaborator missing", async () => {
    const listRow = [{ ownerId: userId, name: "List" }];
    const none: any[] = [];
    (db as any).__setMockResults([listRow, none]);
    const res = await updateListCollaborator(userId, "list-8", "u9", {
      permissionLevel: "viewer" as any,
    });
    expect(res).toBe("notFound");
  });

  // Same shape as updateList: the collaborator lookup and the UPDATE are
  // separate statements, so a concurrent deleteListCollaborator empties the
  // UPDATE.
  it("updateListCollaborator returns notFound when the row is deleted mid-request", async () => {
    (db as any).__setMockResults([
      // List exists and is owned by the caller...
      [{ ownerId: userId, name: "List" }],
      // ...collaborator lookup succeeds...
      [{ id: "collab-1" }],
      // ...then the UPDATE matches nothing.
      [],
    ]);

    const res = await updateListCollaborator(userId, "list-9", "u9", {
      permissionLevel: "viewer" as any,
    });

    expect(res).toBe("notFound");
  });

  it("deleteListCollaborator returns success", async () => {
    const listRow = [{ ownerId: userId, name: "List" }];
    const collabRow = [{ id: "c3" }];
    const userInfo = [{ username: "carol" }];
    (db as any).__setMockResults([listRow, collabRow, userInfo, collabRow]);
    const res = await deleteListCollaborator(userId, "list-9", "u3");
    if (typeof res === "string") throw new Error("unexpected error");
    expect(res.message).toMatch(/removed/i);

    const inserts = (db as any).__getInsertCalls();
    const activity = inserts.find((c: any) => c.table === activityFeed);
    expect(activity.payload.activityType).toBe(
      ActivityType.COLLABORATOR_REMOVED
    );
    expect(activity.payload.listId).toBe("list-9");
    expect(activity.payload.metadata.collaboratorUsername).toBe("carol");
    expect(activity.payload.isCollaborative).toBe(false);
    expect(activity.payload.metadata).not.toHaveProperty("self");
  });

  it("deleteListCollaborator lets a member leave", async () => {
    (db as any).__setMockResults([
      [{ ownerId: "owner-2", name: "List" }],
      [{ id: "c3" }],
      [{ username: "me" }],
      [{ id: "c3" }],
    ]);
    const res = await deleteListCollaborator(userId, "list-9", userId);
    expect(res).toEqual({ message: "You left List" });

    // The membership lookup, whose row gets deleted, is the leaver's own.
    const lookup = (db as any).__getWhereCalls()[1];
    expect(new PgDialect().sqlToQuery(lookup).params).toEqual([
      "list-9",
      userId,
    ]);

    const inserts = (db as any).__getInsertCalls();
    const activity = inserts.find((c: any) => c.table === activityFeed);
    expect(activity.payload).toMatchObject({
      userId,
      isCollaborative: true,
      metadata: { listName: "List", self: true },
    });
  });

  it("deleteListCollaborator still lets a member leave when the activity write fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    (db as any).__setMockResults([
      [{ ownerId: "owner-2", name: "List" }],
      [{ id: "c3" }],
      [{ username: "me" }],
      [{ id: "c3" }],
    ]);
    (db as any).__setActivityInsertShouldFail(true);

    const res = await deleteListCollaborator(userId, "list-9", userId);

    expect(res).toEqual({ message: "You left List" });
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  // Two simultaneous requests both find the row, but only one deletes it.
  it.each([
    ["the owner removes a member", userId, "u3"],
    ["a member leaves", "owner-2", userId],
  ])(
    "deleteListCollaborator returns notFound when the row is already gone as %s",
    async (_name, ownerId, target) => {
      (db as any).__setMockResults([
        [{ ownerId, name: "List" }],
        [{ id: "c3" }],
        [{ username: "carol" }],
        [],
      ]);
      const res = await deleteListCollaborator(userId, "list-9", target);
      expect(res).toBe("notFound");
      expect((db as any).__getInsertCalls()).toEqual([]);
    }
  );

  it("deleteListCollaborator does not let the owner leave", async () => {
    (db as any).__setMockResults([[{ ownerId: userId, name: "List" }], []]);
    const res = await deleteListCollaborator(userId, "list-9", userId);
    expect(res).toBe("notFound");
  });

  describe("getList", () => {
    const details = {
      id: "list-10",
      name: "L",
      description: "D",
      listType: "mixed",
      isPublic: true,
      isArchived: false,
      syncWatchStatus: true,
      ownerId: "owner-2",
      ownerUsername: "harper",
      ownerProfilePictureUrl: null,
      createdAt: now,
      updatedAt: now,
    };
    const access = [{ ownerId: "owner-2", isPublic: true }];

    it("gives a member the full details and their own access", async () => {
      (db as any).__setMockResults([
        access,
        [{ permissionLevel: "viewer" }],
        [details],
        [{ count: 5 }],
        [{ count: 1 }],
      ]);
      await expect(getList(userId, "list-10")).resolves.toEqual({
        ...details,
        access: "viewer",
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        itemCount: 5,
        collaborators: 1,
      });
    });

    it.each([
      ["a visitor", "visitor", userId, [access, []]],
      ["someone signed out", "anonymous", null, [access]],
    ])("tells %s nothing about the members", async (_who, level, id, rows) => {
      (db as any).__setMockResults([...rows, [details], [{ count: 5 }]]);
      await expect(getList(id, "list-10")).resolves.toEqual({
        access: level,
        name: "L",
        description: "D",
        listType: "mixed",
        itemCount: 5,
        ownerUsername: "harper",
      });
    });

    const privateAccess = [{ ownerId: "owner-2", isPublic: false }];

    it.each([
      ["someone signed out", null, [privateAccess]],
      ["a signed-in stranger", userId, [privateAccess, []]],
    ])("hides a private list from %s", async (_who, id, rows) => {
      // The details say public, so only the access check can hide the list.
      (db as any).__setMockResults([...rows, [details], [{ count: 5 }]]);
      await expect(getList(id, "list-10")).resolves.toBe("notFound");
    });

    it("hides a list made private after the access check", async () => {
      (db as any).__setMockResults([
        access,
        [{ ...details, isPublic: false }],
        [{ count: 5 }],
      ]);
      await expect(getList(null, "list-10")).resolves.toBe("notFound");
    });

    it("does not report a failed read as a missing list", async () => {
      vi.mocked(db.select).mockImplementationOnce(() => {
        throw new Error("connection lost");
      });
      await expect(getList(null, "list-10")).rejects.toThrow("connection lost");
    });
  });

  it("listLists returns poster paths", async () => {
    const base = [
      {
        id: "l1",
        name: "A",
        description: null,
        listType: "mixed",
        isPublic: false,
        isArchived: false,
        syncWatchStatus: false,
        ownerId: userId,
        createdAt: now,
        updatedAt: now,
        itemCount: 0,
        collaborators: 0,
      },
      {
        id: "l2",
        name: "B",
        description: null,
        listType: "movies",
        isPublic: false,
        isArchived: false,
        syncWatchStatus: false,
        ownerId: userId,
        createdAt: now,
        updatedAt: now,
        itemCount: 0,
        collaborators: 0,
      },
    ];
    // DATA-06: a single windowed query returns the newest items for *every*
    // list at once, tagged with their listId.
    const posters = [
      { listId: "l1", tmdbId: 1, contentType: "movie" },
      { listId: "l1", tmdbId: 2, contentType: "movie" },
      { listId: "l2", tmdbId: 3, contentType: "movie" },
    ];
    (db as any).__setMockResults([base, posters]);
    const res = await listLists(userId);
    expect(res[0]!.posterPaths).toEqual(["/p1.jpg", "/p2.jpg"]);
    expect(res[1]!.posterPaths).toEqual(["/q1.jpg"]);
  });

  it("listLists issues a bounded number of queries regardless of list count (DATA-06)", async () => {
    const { getAllCachedContent } = await import("../tmdb/cache-utils");

    const run = async (listCount: number) => {
      const many = Array.from({ length: listCount }, (_, i) => ({
        id: `list-${i}`,
        name: `List ${i}`,
        description: null,
        listType: "mixed",
        isPublic: false,
        isArchived: false,
        syncWatchStatus: false,
        ownerId: userId,
        createdAt: now,
        updatedAt: now,
        itemCount: 1,
        collaborators: 0,
      }));
      // One poster row per list, all resolved by the same windowed query.
      const posters = many.map((l) => ({
        listId: l.id,
        tmdbId: 1,
        contentType: "movie",
      }));

      (db as any).__setMockResults([many, posters]);
      (db as any).select.mockClear();
      (getAllCachedContent as any).mockClear();

      const res = await listLists(userId);
      return {
        res,
        selects: (db as any).select.mock.calls.length,
        cacheCalls: (getAllCachedContent as any).mock.calls.length,
        cacheArgs: (getAllCachedContent as any).mock.calls[0]?.[0],
      };
    };

    const small = await run(2);
    const large = await run(40);

    // The query count is constant: the list/count query plus the two halves of
    // the windowed poster query. The old code issued one poster select *and*
    // one cache call per list, so 40 lists meant ~120 round-trips.
    expect(small.selects).toBe(3);
    expect(large.selects).toBe(small.selects);

    expect(small.cacheCalls).toBe(1);
    expect(large.cacheCalls).toBe(1);
    // Deduped to the union of distinct content across every list.
    expect(large.cacheArgs).toEqual([{ tmdbId: 1, contentType: "movie" }]);

    expect(large.res).toHaveLength(40);
    expect(large.res.every((l) => l.posterPaths.length === 1)).toBe(true);
  });

  it("listLists returns early without a poster query when there are no lists", async () => {
    (db as any).__setMockResults([[]]);
    (db as any).select.mockClear();
    const res = await listLists(userId);
    expect(res).toEqual([]);
    expect((db as any).select).toHaveBeenCalledTimes(1);
  });

  it("listArchivedLists returns archived lists", async () => {
    const archived = [
      {
        id: "l3",
        name: "Archived List",
        description: null,
        listType: "mixed",
        isPublic: false,
        isArchived: true,
        syncWatchStatus: false,
        ownerId: userId,
        createdAt: now,
        updatedAt: now,
        itemCount: 0,
        collaborators: 0,
      },
    ];
    const posters = [{ listId: "l3", tmdbId: 1, contentType: "movie" }];

    // The implementation of fetchLists calls db.select(...).where(..., eq(lists.isArchived, isArchived))
    // Our mock setup for db just returns the next result in the queue for the main query.
    // So we just need to provide the expected result.
    (db as any).__setMockResults([archived, posters]);

    const res = await listArchivedLists(userId);
    expect(res).toHaveLength(1);
    expect(res[0]!.isArchived).toBe(true);
    expect(res[0]!.name).toBe("Archived List");
  });

  // Tests for getListItems
  it("getListItems returns items with TMDB and status data", async () => {
    const listData = [{ id: "list-10", ownerId: userId, isPublic: false }];
    const items = [
      {
        id: "itm-1",
        tmdbId: 100,
        contentType: "movie",
        title: "T",
        posterPath: null,
        createdAt: now,
      },
    ];

    (db as any).__setMockResults([listData, items]);

    const res = await getListItems(userId, "list-10");

    if (res === "notFound") throw new Error("unexpected error");
    expect(res.items).toHaveLength(1);
    expect(res.items[0]!.listItemId).toBe("itm-1");
    // enriched data
    expect(res.items[0]!.title).toBe("Movie");
  });

  it("getListItems returns notFound if list does not exist", async () => {
    (db as any).__setMockResults([[]]); // empty list data

    const res = await getListItems(userId, "list-missing");
    expect(res).toBe("notFound");
  });

  async function itemsQuery(
    viewer: string | null,
    watchStatus?: ("watching" | "none")[],
  ) {
    (db as any).__resetInserts();
    (db as any).__setMockResults([
      [{ ownerId: viewer ?? "owner-2", isPublic: true }],
      [{ id: "itm-1", tmdbId: 100, contentType: "movie", createdAt: now }],
    ]);
    const res = await getListItems(viewer, "list-10", watchStatus);
    // The last where() is the items query; the ones before it resolve access.
    const where = (db as any).__getWhereCalls().at(-1);
    return {
      res,
      where: new PgDialect().sqlToQuery(where),
      joins: (db as any).__getLeftJoinCalls().length,
    };
  }

  it("getListItems shows a signed-out visitor a public list without status", async () => {
    const { getAllCachedContent } = await import("../tmdb/cache-utils");
    const unfiltered = await itemsQuery(null);
    const filtered = await itemsQuery(null, ["watching", "none"]);

    if (filtered.res === "notFound") throw new Error("unexpected error");
    expect(filtered.res.items).toHaveLength(1);
    expect(filtered.where).toEqual(unfiltered.where);
    expect(filtered.joins).toBe(0);
    expect(getAllCachedContent).toHaveBeenLastCalledWith(expect.anything(), null);
  });

  it("getListItems filters a signed-in user by their watch status", async () => {
    const unfiltered = await itemsQuery(userId);
    const filtered = await itemsQuery(userId, ["watching"]);

    expect(unfiltered.where.params).not.toContain("watching");
    expect(filtered.where.params).toContain("watching");
    expect(filtered.joins).toBe(1);
  });

  it("getListItems hides a private list from a signed-out visitor", async () => {
    (db as any).__setMockResults([[{ ownerId: "owner-2", isPublic: false }]]);
    const res = await getListItems(null, "list-10");
    expect(res).toBe("notFound");
  });

  it("getListItems applies watch status filters", async () => {
    const listData = [{ id: "list-10", ownerId: userId, isPublic: false }];
    const items = [
      {
        id: "itm-1",
        tmdbId: 100,
        contentType: "movie",
        title: "T",
        posterPath: null,
        createdAt: now,
      },
    ];

    (db as any).__setMockResults([listData, items]);

    const res = await getListItems(userId, "list-10", [
      "watching",
      "completed",
    ]);

    if (res === "notFound") throw new Error("unexpected error");
    expect(res.items).toHaveLength(1);
    // verification that DB query included filtering would happen in the mock setup logic if strict,
    // but here we trust the chain behavior or check called methods if needed.
  });
});
