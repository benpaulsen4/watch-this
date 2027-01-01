import { authedRoute } from "@/lib/api/route";
import * as listsApi from "@/lib/lists/contract";
import { revokeInvite } from "@/lib/lists/invites";
import { revokeInviteSchemas } from "@/lib/lists/schemas";

// DELETE /api/lists/[id]/invites/[inviteId] - Revoke an invite link
export const DELETE = authedRoute(
  listsApi.revokeInvite,
  revokeInviteSchemas,
  ({ user, params }) => revokeInvite(user.id, params.id, params.inviteId),
);
