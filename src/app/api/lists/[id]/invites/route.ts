import { authedRoute } from "@/lib/api/route";
import * as listsApi from "@/lib/lists/contract";
import { createInvite, listInvites } from "@/lib/lists/invites";
import { createInviteSchemas, listInvitesSchemas } from "@/lib/lists/schemas";

// GET /api/lists/[id]/invites - Unexpired invite links, including full ones
export const GET = authedRoute(
  listsApi.listInvites,
  listInvitesSchemas,
  ({ user, params }) => listInvites(user.id, params.id),
);

// POST /api/lists/[id]/invites - Create an invite link
export const POST = authedRoute(
  listsApi.createInvite,
  createInviteSchemas,
  ({ user, params, body }) => createInvite(user.id, params.id, body),
);
