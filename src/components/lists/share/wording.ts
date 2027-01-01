import { PermissionLevel, type PermissionLevelEnum } from "@/lib/db/schema";
import type { ListInvite } from "@/lib/lists/types";

export const ROLE_LABELS: Record<PermissionLevelEnum, string> = {
  [PermissionLevel.COLLABORATOR]: "Can edit",
  [PermissionLevel.VIEWER]: "Can view",
};

export const joinedText = ({ uses, maxUses }: ListInvite) =>
  uses === 0 ? "Not used yet" : `${uses} of ${maxUses} joined`;

export const expiresText = ({ expiresAt }: ListInvite) =>
  `Expires ${new Date(expiresAt).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
  })}`;
