import { Clapperboard, Eye, type LucideIcon, Pencil, RefreshCw } from "lucide-react";

import { ProfileImage } from "@/components/ui/ProfileImage";
import type { OpenInvite } from "@/lib/lists/types";

const count = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** What the list is, and what joining it means. */
export function InviteDetails({ invite }: { invite: OpenInvite }) {
  const canEdit = invite.permissionLevel === "collaborator";
  const terms: Array<[LucideIcon, string]> = [
    canEdit
      ? [Pencil, "You can add and remove items."]
      : [Eye, "You can see the list, but not change it."],
  ];
  if (invite.syncWatchStatus) {
    terms.push([
      RefreshCw,
      canEdit
        ? "This list syncs watch status. When a member updates one of its items, everyone's status changes, including yours."
        : "This list syncs watch status. When a member who can edit updates one of its items, your status changes too.",
    ]);
  }
  terms.push([
    Clapperboard,
    "You may appear in other members' Series Finale, and they may appear in yours.",
  ]);

  return (
    <>
      <div>
        <div className="mb-2 flex items-center gap-2">
          <ProfileImage
            src={invite.ownerProfilePictureUrl}
            username={invite.ownerUsername}
            size="sm"
          />
          <p className="min-w-0 truncate text-sm text-gray-300 md:text-base">
            <strong className="font-semibold text-gray-100">
              {invite.ownerUsername}
            </strong>{" "}
            invited you to
          </p>
        </div>
        <h1 className="text-[2rem] leading-tight font-bold text-balance break-words text-white md:text-5xl md:leading-tight">
          {invite.listName}
        </h1>
        <p className="mt-2 text-sm text-gray-400 md:text-base">
          {count(invite.itemCount, "item", "items")} ·{" "}
          {count(invite.peopleCount, "person", "people")}
        </p>
      </div>

      <ul className="space-y-3 text-sm text-gray-300 md:text-base">
        {terms.map(([Icon, text]) => (
          <li key={text} className="flex gap-3">
            <Icon
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 flex-none text-gray-400 md:mt-1"
            />
            {text}
          </li>
        ))}
      </ul>
    </>
  );
}
