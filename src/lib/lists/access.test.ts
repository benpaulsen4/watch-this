import { beforeEach, describe, expect, it, vi } from "vitest";

const { results } = vi.hoisted(() => ({ results: [] as unknown[][] }));

vi.mock("../db", () => {
  const chain = {
    from: () => chain,
    where: () => chain,
    limit: async () => results.shift() ?? [],
  };
  return {
    db: { select: () => chain },
    lists: {},
    listCollaborators: {},
    PermissionLevel: { COLLABORATOR: "collaborator", VIEWER: "viewer" },
  };
});

import { getListAccess, isListMember, type ListAccess } from "./access";

const privateList = { ownerId: "owner", isPublic: false };
const publicList = { ownerId: "owner", isPublic: true };

describe("getListAccess", () => {
  beforeEach(() => {
    results.length = 0;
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
