// @vitest-environment node
import { getTableName, type SQL, type Table } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { results, inserts, conditions, getListAccess } = vi.hoisted(() => ({
  results: [] as unknown[][],
  inserts: [] as { table: unknown; values: Record<string, unknown> }[],
  conditions: [] as unknown[],
  getListAccess: vi.fn(),
}));

vi.mock("../db", async () => {
  // Real tables, so the captured conditions render with their column names.
  const schema =
    await vi.importActual<typeof import("../db/schema")>("../db/schema");
  let table: unknown;
  // Every query ends by awaiting the chain, which takes the next result.
  const chain: Record<string, unknown> = {
    values: (values: Record<string, unknown>) => {
      inserts.push({ table, values });
      return chain;
    },
    where: (condition: unknown) => {
      conditions.push(condition);
      return chain;
    },
    then: (resolve: (rows: unknown[]) => unknown) =>
      Promise.resolve(results.shift() ?? []).then(resolve),
  };
  for (const method of [
    "from",
    "leftJoin",
    "groupBy",
    "orderBy",
    "returning",
  ]) {
    chain[method] = () => chain;
  }
  const db = {
    select: () => chain,
    delete: () => chain,
    insert: (into: unknown) => {
      table = into;
      return chain;
    },
  };
  return { ...schema, db };
});

vi.mock("./access", () => ({ getListAccess }));
vi.mock("../seo/site", () => ({
  getSiteUrl: (path: string) => `https://watch.test${path}`,
}));

import { createInvite, listInvites, revokeInvite } from "./invites";

const row = {
  id: "i1",
  listId: "l1",
  token: "tok",
  permissionLevel: "collaborator",
  maxUses: 5,
  expiresAt: new Date(Date.now() + 60_000),
  createdAt: new Date(),
};

const insertedInto = (name: string) =>
  inserts.filter(({ table }) => getTableName(table as Table) === name);

const renderCondition = (index: number) =>
  new PgDialect().sqlToQuery(conditions[index] as SQL);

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
    results.push([], [row]);
    const before = Date.now();
    await createInvite("owner", "l1", { permissionLevel: "viewer", maxUses: 3 });

    const { values } = insertedInto("list_invites")[0]!;
    expect(values).toMatchObject({
      listId: "l1",
      permissionLevel: "viewer",
      maxUses: 3,
    });
    expect(values.token).toMatch(/^[\w-]{22}$/);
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
      sql: '("list_invites"."id" = $1 and "list_invites"."list_id" = $2)',
      params: ["i1", "l1"],
    });
  });

  it("shows this list's live links, and clears only its expired ones", async () => {
    results.push([], [], [row]);
    await listInvites("owner", "l1");
    await createInvite("owner", "l1", { permissionLevel: "viewer", maxUses: 1 });

    const [live, cleared] = [renderCondition(0), renderCondition(1)];
    expect(live.sql).toBe(
      '("list_invites"."list_id" = $1 and "list_invites"."expires_at" > $2)',
    );
    expect(cleared.sql).toBe(
      '("list_invites"."list_id" = $1 and "list_invites"."expires_at" <= $2)',
    );
    expect([live.params[0], cleared.params[0]]).toEqual(["l1", "l1"]);
  });
});
