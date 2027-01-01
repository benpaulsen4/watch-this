import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { results, conditions } = vi.hoisted(() => ({
  results: [] as unknown[][],
  conditions: [] as unknown[],
}));

vi.mock("../db", async () => {
  // Real tables, so the captured conditions render with their column names.
  const { lists, listCollaborators } =
    await vi.importActual<typeof import("../db/schema")>("../db/schema");
  const chain = {
    from: () => chain,
    where: (condition: unknown) => {
      conditions.push(condition);
      return chain;
    },
    limit: async () => results.shift() ?? [],
  };
  return {
    db: { select: () => chain },
    lists,
    listCollaborators,
    PermissionLevel: { COLLABORATOR: "collaborator", VIEWER: "viewer" },
  };
});

import { getListAccess, isListMember, type ListAccess } from "./access";

const privateList = { ownerId: "owner", isPublic: false };
const publicList = { ownerId: "owner", isPublic: true };

describe("getListAccess", () => {
  beforeEach(() => {
    results.length = 0;
    conditions.length = 0;
  });

  it("looks up membership for this list and this user only", async () => {
    results.push([privateList], []);
    await getListAccess("u1", "list-1");

    const query = new PgDialect().sqlToQuery(conditions[1] as SQL);
    expect(query.sql).toBe(
      '("list_collaborators"."list_id" = $1 and "list_collaborators"."user_id" = $2)',
    );
    expect(query.params).toEqual(["list-1", "u1"]);
  });

  it.each<[string, string | null, object[], object[], ListAccess | null]>([
    ["the owner", "owner", [privateList], [], "owner"],
    [
      "a member who can edit",
      "u1",
      [privateList],
      [{ permissionLevel: "collaborator" }],
      "collaborator",
    ],
    [
      "a member who can view",
      "u1",
      [privateList],
      [{ permissionLevel: "viewer" }],
      "viewer",
    ],
    [
      "a member of a public list",
      "u1",
      [publicList],
      [{ permissionLevel: "viewer" }],
      "viewer",
    ],
    ["a stranger on a public list", "u1", [publicList], [], "visitor"],
    ["a stranger on a private list", "u1", [privateList], [], null],
    ["someone signed out on a public list", null, [publicList], [], "anonymous"],
    ["someone signed out on a private list", null, [privateList], [], null],
    ["a missing list", "u1", [], [], null],
  ])("for %s", async (_name, userId, list, member, expected) => {
    results.push(list, member);
    await expect(getListAccess(userId, "list-1")).resolves.toBe(expected);
  });
});

describe("isListMember", () => {
  it.each<[ListAccess | null, boolean]>([
    ["owner", true],
    ["collaborator", true],
    ["viewer", true],
    ["visitor", false],
    ["anonymous", false],
    [null, false],
  ])("%s -> %s", (access, expected) => {
    expect(isListMember(access)).toBe(expected);
  });
});
