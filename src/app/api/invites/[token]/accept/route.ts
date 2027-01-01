import { authedRoute } from "@/lib/api/route";
import * as listsApi from "@/lib/lists/contract";
import { acceptInvite } from "@/lib/lists/invites";
import { acceptInviteSchemas } from "@/lib/lists/schemas";

// POST /api/invites/[token]/accept - Join a list from an invite link
export const POST = authedRoute(
  listsApi.acceptInvite,
  acceptInviteSchemas,
  ({ user, params }) => acceptInvite(user.id, params.token),
);
