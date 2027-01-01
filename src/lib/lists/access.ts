import { and, eq } from "drizzle-orm";

import { db, listCollaborators, lists, PermissionLevel } from "../db";
import type { GetListResponse, MemberList } from "./types";

/**
 * What someone may do with a list. `visitor` is signed in but not a member and
 * `anonymous` is signed out; both only exist for public lists.
 */
export type ListAccess =
  | "owner"
  | "collaborator"
  | "viewer"
  | "visitor"
  | "anonymous";

export type MemberAccess = Exclude<ListAccess, "visitor" | "anonymous">;

/** Null means no access or no such list. Callers must not reveal which. */
export async function getListAccess(
  userId: string | null,
  listId: string,
): Promise<ListAccess | null> {
  const [list] = await db
    .select({ ownerId: lists.ownerId, isPublic: lists.isPublic })
    .from(lists)
    .where(eq(lists.id, listId))
    .limit(1);
  if (!list) return null;

  if (userId) {
    if (list.ownerId === userId) return "owner";

    const [member] = await db
      .select({ permissionLevel: listCollaborators.permissionLevel })
      .from(listCollaborators)
      .where(
        and(
          eq(listCollaborators.listId, listId),
          eq(listCollaborators.userId, userId),
        ),
      )
      .limit(1);
    if (member) {
      return member.permissionLevel === PermissionLevel.COLLABORATOR
        ? "collaborator"
        : "viewer";
    }
  }

  if (!list.isPublic) return null;
  return userId ? "visitor" : "anonymous";
}

export function isListMember(
  access: ListAccess | null,
): access is MemberAccess {
  return access === "owner" || access === "collaborator" || access === "viewer";
}

export function isMemberList(list: GetListResponse): list is MemberList {
  return isListMember(list.access);
}
