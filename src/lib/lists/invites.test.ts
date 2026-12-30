// @vitest-environment node
import { getTableName, type SQL, type Table } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { results, inserts, conditions, getListAccess } = vi.hoisted(() => ({
  results: [] as unknown[][],
  inserts: [] as { table: unknown; values: Record<string, unknown> }[],
  conditions: [] as { operation: string; condition: unknown }[],
  getListAccess: vi.fn(),
}));

vi.mock("../db", async () => {
  // Real tables, so the captured conditions render with their column names.
  const schema =
    await vi.importActual<typeof import("../db/schema")>("../db/schema");
  let table: unknown;
  let operation = "";
  const start = (name: string) => {
    operation = name;
    return chain;
  };
  // Every query ends by awaiting the chain, which takes the next result.
  const chain: Record<string, unknown> = {
    values: (values: Record<string, unknown>) => {
      inserts.push({ table, values });
      return chain;
    },
    where: (condition: unknown) => {
      conditions.push({ operation, condition });
      return chain;
    },
    then: (resolve: (rows: unknown[]) => unknown) =>
      Promise.resolve(results.shift() ?? []).then(resolve),
  };
  for (const method of [
    "from",
    "leftJoin",
    "innerJoin",
    "groupBy",
    "orderBy",
    "limit",
    "for",
    "returning",
    "onConflictDoNothing",
  ]) {
    chain[method] = () => chain;
  }
  const db = {
    select: () => start("select"),
    delete: () => start("delete"),
    insert: (into: unknown) => {
      table = into;
      return chain;
    },
    transaction: (run: (tx: unknown) => unknown) => run(db),
  };
  return { ...schema, db };
});

vi.mock("./access", () => ({ getListAccess }));
vi.mock("../seo/site", () => ({
  getSiteUrl: (path: string) => `https://watch.test${path}`,
}));
vi.mock("../tmdb/cache-utils", () => ({
  getAllCachedContent: vi.fn(async (items: { tmdbId: number }[]) =>
    items.map(({ tmdbId }) => ({
      posterPath: tmdbId === 1 ? null : `/${tmdbId}.jpg`,
    })),
  ),
}));

import {
  acceptInvite,
  createInvite,
  getInvitePreview,
  listInvites,
  revokeInvite,
} from "./invites";

const row = {
  id: "i1",
  listId: "l1",
  token: "tok",
  permissionLevel: "collaborator",
  maxUses: 5,
  expiresAt: new Date(Date.now() + 60_000),
  createdAt: new Date(),
};
const joinable = {
  id: "i1",
  listId: "l1",
  permissionLevel: "collaborator",
  maxUses: 2,
  expiresAt: new Date(Date.now() + 60_000),
  ownerId: "owner",
  listName: "Movies",
};
const expired = { ...joinable, expiresAt: new Date(Date.now() - 1) };

const insertedInto = (name: string) =>
  inserts.filter(({ table }) => getTableName(table as Table) === name);

const renderCondition = (index: number) => {
  const { operation, condition } = conditions[index]!;
  return { operation, ...new PgDialect().sqlToQuery(condition as SQL) };
};

beforeEach(() => {
  results.length = 0;
  inserts.length = 0;
  conditions.length = 0;
  getListAccess.mockResolvedValue("owner");
});

describe("managing invites", () => {
  it.each([
    [null, "notFound"],
    ["collaborator", "forbidden"],
    ["viewer", "forbidden"],
    ["visitor", "forbidden"],
  ])("refuses someone whose access is %s", async (access, expected) => {
    getListAccess.mockResolvedValue(access);
    const input = { permissionLevel: "viewer", maxUses: 1 } as const;
    await expect(listInvites("u1", "l1")).resolves.toBe(expected);
    await expect(createInvite("u1", "l1", input)).resolves.toBe(expected);
    await expect(revokeInvite("u1", "l1", "i1")).resolves.toBe(expected);
    expect(inserts).toEqual([]);
    expect(conditions).toEqual([]);
  });

  it("lists links with their address and how many people joined", async () => {
    results.push([{ invite: row, uses: 2 }]);
    await expect(listInvites("owner", "l1")).resolves.toEqual({
      invites: [
        {
          id: "i1",
          url: "https://watch.test/invite/tok",
          permissionLevel: "collaborator",
          maxUses: 5,
          uses: 2,
          expiresAt: row.expiresAt.toISOString(),
        },
      ],
    });
  });

  it("creates an unguessable link that lasts 7 days", async () => {
    results.push([], [row], [], [row]);
    const before = Date.now();
    const input = { permissionLevel: "viewer", maxUses: 3 } as const;
    await expect(createInvite("owner", "l1", input)).resolves.toEqual({
      invite: {
        id: "i1",
        url: "https://watch.test/invite/tok",
        permissionLevel: "collaborator",
        maxUses: 5,
        uses: 0,
        expiresAt: row.expiresAt.toISOString(),
      },
    });
    await createInvite("owner", "l1", input);

    const { values } = insertedInto("list_invites")[0]!;
    expect(values).toMatchObject({
      listId: "l1",
      permissionLevel: "viewer",
      maxUses: 3,
    });
    expect(values.token).toMatch(/^[\w-]{22}$/);
    expect(insertedInto("list_invites")[1]!.values.token).not.toBe(
      values.token,
    );
    const lifetime = (values.expiresAt as Date).getTime() - before;
    expect(lifetime / 86_400_000).toBeCloseTo(7, 3);
  });

  it("reports whether there was a link to revoke", async () => {
    results.push([{ id: "i1" }], []);
    await expect(revokeInvite("owner", "l1", "i1")).resolves.toEqual({
      message: "Invite link revoked",
    });
    await expect(revokeInvite("owner", "l1", "i1")).resolves.toBe("notFound");
  });

  it("revokes a link only through the list it belongs to", async () => {
    await revokeInvite("owner", "l1", "i1");
    expect(renderCondition(0)).toMatchObject({
      operation: "delete",
      sql: '("list_invites"."id" = $1 and "list_invites"."list_id" = $2)',
      params: ["i1", "l1"],
    });
  });

  it("shows this list's live links, and clears only its expired ones", async () => {
    results.push([], [], [row]);
    await listInvites("owner", "l1");
    await createInvite("owner", "l1", { permissionLevel: "viewer", maxUses: 1 });

    const [live, cleared] = [renderCondition(0), renderCondition(1)];
    expect([live.operation, cleared.operation]).toEqual(["select", "delete"]);
    expect(live.sql).toBe(
      '("list_invites"."list_id" = $1 and "list_invites"."expires_at" > $2)',
    );
    expect(cleared.sql).toBe(
      '("list_invites"."list_id" = $1 and "list_invites"."expires_at" <= $2)',
    );
    expect([live.params[0], cleared.params[0]]).toEqual(["l1", "l1"]);
  });
});

describe("acceptInvite", () => {
  it("adds the person, uses a place and tells the list", async () => {
    results.push([joinable], [], [{ userId: "u2" }], [{ id: "c1" }]);
    await expect(acceptInvite("u1", "tok")).resolves.toEqual({ listId: "l1" });

    expect(insertedInto("list_collaborators")[0]!.values).toEqual({
      listId: "l1",
      userId: "u1",
      permissionLevel: "collaborator",
    });
    expect(insertedInto("list_invite_uses")[0]!.values).toEqual({
      inviteId: "i1",
      userId: "u1",
    });
    expect(insertedInto("activity_feed")[0]!.values).toMatchObject({
      userId: "u1",
      activityType: "collaborator_added",
      listId: "l1",
      isCollaborative: true,
      metadata: { listName: "Movies", via: "invite" },
    });
  });

  it("looks up the link, then this person's membership, then its uses", async () => {
    results.push([joinable], [], [], [{ id: "c1" }]);
    await acceptInvite("u1", "tok");

    expect([0, 1, 2].map(renderCondition)).toMatchObject([
      { sql: '"list_invites"."token" = $1', params: ["tok"] },
      {
        sql: '("list_collaborators"."list_id" = $1 and "list_collaborators"."user_id" = $2)',
        params: ["l1", "u1"],
      },
      { sql: '"list_invite_uses"."invite_id" = $1', params: ["i1"] },
    ]);
  });

  it.each<[string, string, unknown[][]]>([
    ["the owner", "owner", [[joinable]]],
    ["a member", "u1", [[joinable], [{ id: "c1" }]]],
    ["a member whose link has expired", "u1", [[expired], [{ id: "c1" }]]],
    [
      "someone added by username at the same moment",
      "u1",
      [[joinable], [], [], []],
    ],
  ])("takes %s to the list without using a place", async (_n, user, rows) => {
    results.push(...rows);
    await expect(acceptInvite(user, "tok")).resolves.toEqual({ listId: "l1" });
    expect(insertedInto("list_invite_uses")).toEqual([]);
    expect(insertedInto("activity_feed")).toEqual([]);
  });

  it.each<[string, unknown[][]]>([
    ["unknown or revoked", [[]]],
    ["expired", [[expired], []]],
    ["full", [[joinable], [], [{ userId: "u2" }, { userId: "u3" }]]],
    ["already used by this person", [[joinable], [], [{ userId: "u1" }]]],
  ])("gives the same answer when the link is %s", async (_name, rows) => {
    results.push(...rows);
    await expect(acceptInvite("u1", "tok")).resolves.toBe("invalid");
    expect(inserts).toEqual([]);
  });
});

describe("getInvitePreview", () => {
  const summary = {
    ownerUsername: "harper",
    ownerProfilePictureUrl: null,
    syncWatchStatus: true,
    itemCount: 24,
    memberCount: 2,
  };

  it("describes the list to someone signed out", async () => {
    results.push(
      [joinable],
      [{ userId: "u2" }],
      [summary],
      [1, 2, 3, 4, 5, 6].map((tmdbId) => ({ tmdbId, contentType: "movie" })),
    );
    await expect(getInvitePreview(null, "tok")).resolves.toEqual({
      state: "open",
      permissionLevel: "collaborator",
      listName: "Movies",
      ownerUsername: "harper",
      ownerProfilePictureUrl: null,
      syncWatchStatus: true,
      itemCount: 24,
      peopleCount: 3,
      posterPaths: ["/2.jpg", "/3.jpg", "/4.jpg", "/5.jpg"],
    });
  });

  it("sends a member to the list, even from an expired link", async () => {
    results.push([expired], [{ id: "c1" }]);
    await expect(getInvitePreview("u1", "tok")).resolves.toEqual({
      state: "member",
      listId: "l1",
    });
  });

  it.each<[string, unknown[][]]>([
    ["unknown", [[]]],
    ["expired", [[expired]]],
    ["full", [[joinable], [{ userId: "u2" }, { userId: "u3" }]]],
  ])("says only that a link is invalid when it is %s", async (_name, rows) => {
    results.push(...rows);
    await expect(getInvitePreview(null, "tok")).resolves.toEqual({
      state: "invalid",
    });
  });
});
