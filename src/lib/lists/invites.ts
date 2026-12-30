import { randomBytes } from "node:crypto";

import { and, asc, count, eq, gt, lte } from "drizzle-orm";

import {
  db,
  listInvites as invitesTable,
  listInviteUses,
  type PermissionLevelEnum,
} from "../db";
import { expectRow } from "../db/expectRow";
import { getSiteUrl } from "../seo/site";
import { getListAccess } from "./access";
import type { CreateInviteInput, DeleteResponse, ListInvite } from "./types";

const INVITE_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

type InviteRow = typeof invitesTable.$inferSelect;

function toListInvite(row: InviteRow, uses: number): ListInvite {
  return {
    id: row.id,
    url: getSiteUrl(`/invite/${row.token}`),
    permissionLevel: row.permissionLevel as PermissionLevelEnum,
    maxUses: row.maxUses,
    uses,
    expiresAt: row.expiresAt.toISOString(),
  };
}

/** The reason this person may not manage the list's invites, or null if they may. */
async function refusal(
  userId: string,
  listId: string,
): Promise<"notFound" | "forbidden" | null> {
  const access = await getListAccess(userId, listId);
  if (!access) return "notFound";
  return access === "owner" ? null : "forbidden";
}

export async function listInvites(
  userId: string,
  listId: string,
): Promise<{ invites: ListInvite[] } | "notFound" | "forbidden"> {
  const refused = await refusal(userId, listId);
  if (refused) return refused;

  const rows = await db
    .select({ invite: invitesTable, uses: count(listInviteUses.userId) })
    .from(invitesTable)
    .leftJoin(listInviteUses, eq(listInviteUses.inviteId, invitesTable.id))
    .where(
      and(
        eq(invitesTable.listId, listId),
        gt(invitesTable.expiresAt, new Date()),
      ),
    )
    .groupBy(invitesTable.id)
    .orderBy(asc(invitesTable.createdAt));

  return { invites: rows.map(({ invite, uses }) => toListInvite(invite, uses)) };
}

export async function createInvite(
  userId: string,
  listId: string,
  input: CreateInviteInput,
): Promise<{ invite: ListInvite } | "notFound" | "forbidden"> {
  const refused = await refusal(userId, listId);
  if (refused) return refused;

  // Clears up here because the app has no scheduled jobs.
  await db
    .delete(invitesTable)
    .where(
      and(
        eq(invitesTable.listId, listId),
        lte(invitesTable.expiresAt, new Date()),
      ),
    );

  const row = expectRow(
    await db
      .insert(invitesTable)
      .values({
        listId,
        token: randomBytes(16).toString("base64url"),
        permissionLevel: input.permissionLevel,
        maxUses: input.maxUses,
        expiresAt: new Date(Date.now() + INVITE_LIFETIME_MS),
      })
      .returning(),
    "createInvite insert listInvites",
  );

  return { invite: toListInvite(row, 0) };
}

/** People who already joined keep their access. */
export async function revokeInvite(
  userId: string,
  listId: string,
  inviteId: string,
): Promise<DeleteResponse | "notFound" | "forbidden"> {
  const refused = await refusal(userId, listId);
  if (refused) return refused;

  const deleted = await db
    .delete(invitesTable)
    .where(and(eq(invitesTable.id, inviteId), eq(invitesTable.listId, listId)))
    .returning({ id: invitesTable.id });

  return deleted.length > 0 ? { message: "Invite link revoked" } : "notFound";
}
