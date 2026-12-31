import { QrCode } from "lucide-react";
import { useId } from "react";

import { Button } from "@/components/ui/Button";
import type { ListInvite } from "@/lib/lists/types";

import { expiresText, joinedText, ROLE_LABELS } from "./wording";

interface ActiveInvitesProps {
  /** Those with places left. */
  invites: ListInvite[];
  onShow: (invite: ListInvite) => void;
}

export function ActiveInvites({ invites, onShow }: ActiveInvitesProps) {
  const id = useId();
  if (invites.length === 0) return null;

  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-medium text-gray-200">Active Invite Links</h3>
      <ul className="flex flex-col gap-3">
        {invites.map((invite) => (
          <li key={invite.id} className="flex items-center gap-3">
            <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full border border-dashed border-gray-600">
              <QrCode aria-hidden="true" className="h-5 w-5 text-gray-400" />
            </span>
            <div id={`${id}-${invite.id}`} className="min-w-0 flex-1">
              <p className="text-sm font-medium text-gray-100">
                {joinedText(invite)}
              </p>
              <p className="text-xs text-gray-400">
                {ROLE_LABELS[invite.permissionLevel]} · {expiresText(invite)}
              </p>
            </div>
            <Button
              variant="outline"
              aria-describedby={`${id}-${invite.id}`}
              onClick={() => onShow(invite)}
            >
              Show
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
