import { randomBytes } from "node:crypto";

import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  isNotNull,
  lte,
  sql,
} from "drizzle-orm";

import {
  activityFeed,
  ActivityType,
  db,
  listCollaborators,
  listInvites as invitesTable,
  listInviteUses,
  listItems,
  lists,
  type PermissionLevelEnum,
  tmdbCache,
  users,
} from "../db";
import { expectRow } from "../db/expectRow";
import { getSiteUrl } from "../seo/site";
import { getListAccess } from "./access";
import type {
  CreateInviteInput,
  DeleteResponse,
  InvitePreview,
  ListInvite,
} from "./types";

const INVITE_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

/** Checked before any query, because Postgres throws on a NUL byte. */
const TOKEN_FORMAT = /^[\w-]{22}$/;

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

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function selectInvite(source: typeof db | Tx, token: string) {
  return source
    .select({
      id: invitesTable.id,
      listId: invitesTable.listId,
      permissionLevel: invitesTable.permissionLevel,
      maxUses: invitesTable.maxUses,
      expiresAt: invitesTable.expiresAt,
      ownerId: lists.ownerId,
      listName: lists.name,
    })
    .from(invitesTable)
    .innerJoin(lists, eq(lists.id, invitesTable.listId))
    .where(eq(invitesTable.token, token))
    .limit(1);
}

type JoinableInvite = Awaited<ReturnType<typeof selectInvite>>[number];

async function isMember(
  source: typeof db | Tx,
  userId: string,
  invite: JoinableInvite,
): Promise<boolean> {
  if (invite.ownerId === userId) return true;
  const rows = await source
    .select({ id: listCollaborators.id })
    .from(listCollaborators)
    .where(
      and(
        eq(listCollaborators.listId, invite.listId),
        eq(listCollaborators.userId, userId),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

async function hasPlaceFor(
  source: typeof db | Tx,
  userId: string | null,
  invite: JoinableInvite,
): Promise<boolean> {
  if (invite.expiresAt <= new Date()) return false;
  const uses = await source
    .select({ userId: listInviteUses.userId })
    .from(listInviteUses)
    .where(eq(listInviteUses.inviteId, invite.id));
  return (
    uses.length < invite.maxUses && !uses.some((use) => use.userId === userId)
  );
}

/**
 * "invalid" covers unknown, revoked, expired, full and already-used links alike,
 * so an answer never says why a link does not work.
 */
export async function acceptInvite(
  userId: string,
  token: string,
): Promise<{ listId: string } | "invalid"> {
  if (!TOKEN_FORMAT.test(token)) return "invalid";

  const result = await db.transaction(async (tx) => {
    // The lock stops two people taking the last place.
    const [invite] = await selectInvite(tx, token).for("update", {
      of: invitesTable,
    });
    if (!invite) return "invalid" as const;

    // Before the checks below, so a double tap or a member opening an old link
    // still reaches the list.
    if (await isMember(tx, userId, invite)) return { invite, joined: false };
    if (!(await hasPlaceFor(tx, userId, invite))) return "invalid" as const;

    // Empty when this person became a member a moment ago, by username or
    // another link.
    const added = await tx
      .insert(listCollaborators)
      .values({
        listId: invite.listId,
        userId,
        permissionLevel: invite.permissionLevel,
      })
      .onConflictDoNothing()
      .returning({ id: listCollaborators.id });
    if (added.length === 0) return { invite, joined: false };

    await tx.insert(listInviteUses).values({ inviteId: invite.id, userId });
    return { invite, joined: true };
  });

  if (result === "invalid") return "invalid";

  const { invite, joined } = result;
  if (joined) {
    try {
      await db.insert(activityFeed).values({
        userId,
        activityType: ActivityType.COLLABORATOR_ADDED,
        listId: invite.listId,
        metadata: {
          listName: invite.listName,
          permissionLevel: invite.permissionLevel,
          via: "invite",
        },
        // This is how the owner learns that someone joined.
        isCollaborative: true,
      });
    } catch (error) {
      console.error("Error in acceptInvite activity:", error);
    }
  }

  return { listId: invite.listId };
}

/** Newest first. Reads the cache only, so a TMDB outage cannot break this. */
async function newestPosters(listId: string): Promise<string[]> {
  const rows = await db
    .select({ posterPath: tmdbCache.posterPath })
    .from(listItems)
    .innerJoin(
      tmdbCache,
      and(
        eq(tmdbCache.tmdbId, listItems.tmdbId),
        eq(tmdbCache.contentType, listItems.contentType),
      ),
    )
    .where(and(eq(listItems.listId, listId), isNotNull(tmdbCache.posterPath)))
    .orderBy(desc(listItems.createdAt))
    .limit(4);
  return rows.flatMap(({ posterPath }) => (posterPath ? [posterPath] : []));
}

/** What the invite page shows. Reading it never uses up the link. */
export async function getInvitePreview(
  userId: string | null,
  token: string,
): Promise<InvitePreview> {
  if (!TOKEN_FORMAT.test(token)) return { state: "invalid" };

  const [invite] = await selectInvite(db, token);
  if (!invite) return { state: "invalid" };
  if (userId && (await isMember(db, userId, invite))) {
    return { state: "member", listId: invite.listId };
  }
  if (!(await hasPlaceFor(db, userId, invite))) return { state: "invalid" };

  const [summary] = await db
    .select({
      ownerUsername: users.username,
      ownerProfilePictureUrl: users.profilePictureUrl,
      syncWatchStatus: lists.syncWatchStatus,
      itemCount: sql<number>`(
        SELECT COUNT(*)::int FROM ${listItems}
        WHERE ${listItems.listId} = ${lists.id}
      )`,
      memberCount: sql<number>`(
        SELECT COUNT(*)::int FROM ${listCollaborators}
        WHERE ${listCollaborators.listId} = ${lists.id}
      )`,
    })
    .from(lists)
    .innerJoin(users, eq(users.id, lists.ownerId))
    .where(eq(lists.id, invite.listId));
  // The list can be deleted between these queries.
  if (!summary) return { state: "invalid" };

  return {
    state: "open",
    permissionLevel: invite.permissionLevel as PermissionLevelEnum,
    listName: invite.listName,
    ownerUsername: summary.ownerUsername,
    ownerProfilePictureUrl: summary.ownerProfilePictureUrl,
    syncWatchStatus: summary.syncWatchStatus,
    itemCount: summary.itemCount,
    peopleCount: summary.memberCount + 1,
    posterPaths: await newestPosters(invite.listId),
  };
}
