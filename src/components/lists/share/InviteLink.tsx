"use client";

import { useMutation } from "@tanstack/react-query";
import { Share } from "lucide-react";

import { Button } from "@/components/ui/Button";
import QRCode from "@/components/ui/QRCode";
import { api, errorMessage, isApiError } from "@/lib/api/client";
import { revokeInvite } from "@/lib/lists/contract";
import type { ListInvite } from "@/lib/lists/types";

import { CopyLink } from "./CopyLink";
import { expiresText, joinedText } from "./wording";

interface InviteLinkProps {
  listId: string;
  listName: string;
  invite: ListInvite;
  onRevoked: () => void;
}

export function InviteLink({
  listId,
  listName,
  invite,
  onRevoked,
}: InviteLinkProps) {
  const revoke = useMutation({
    mutationFn: () =>
      api(revokeInvite, { params: { id: listId, inviteId: invite.id } }),
    onSuccess: onRevoked,
    onError: (error) => {
      // Already gone, which is what they asked for.
      if (isApiError(error, revokeInvite) && error.code === "notFound") {
        onRevoked();
      }
    },
  });

  // Only this dialog renders it, which never happens on the server.
  const canShare = typeof navigator.share === "function";
  const share = async () => {
    try {
      await navigator.share({
        title: `Join "${listName}" on WatchThis`,
        url: invite.url,
      });
    } catch {
      // They closed the share sheet, or the browser refused. Copy still works.
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {revoke.isError && (
        <p role="alert" className="text-sm text-red-400">
          {errorMessage(revoke.error, "Failed to revoke the invite link")}
        </p>
      )}

      <QRCode value={invite.url} size={208} className="mx-auto rounded-lg" />
      <CopyLink url={invite.url} label="Invite link" variant="default" />
      {canShare && (
        <Button variant="outline" onClick={share}>
          <Share aria-hidden="true" className="mr-2 h-4 w-4" />
          Share with Another App
        </Button>
      )}

      <div className="flex items-center justify-between gap-4 border-t border-gray-800 pt-4">
        <div>
          <p role="status" className="text-sm font-medium text-gray-100">
            {joinedText(invite)}
          </p>
          <p className="text-xs text-gray-400">
            {invite.maxUses === 1
              ? "Single use"
              : `Up to ${invite.maxUses} people`}{" "}
            · {expiresText(invite)}
          </p>
        </div>
        <Button
          variant="destructive"
          loading={revoke.isPending}
          onClick={() => revoke.mutate()}
        >
          Revoke Link
        </Button>
      </div>
    </div>
  );
}
