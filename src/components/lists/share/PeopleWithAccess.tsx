"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useUser } from "@/components/providers/AuthProvider";
import { Dropdown } from "@/components/ui/Dropdown";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { ProfileImage } from "@/components/ui/ProfileImage";
import { api, errorMessage } from "@/lib/api/client";
import type { PermissionLevelEnum } from "@/lib/db/schema";
import * as listsApi from "@/lib/lists/contract";
import type { Collaborator, MemberList } from "@/lib/lists/types";

import { ROLE_OPTIONS } from "./InvitePeople";
import { ROLE_LABELS } from "./wording";

const REMOVE = "remove";

interface PeopleWithAccessProps {
  list: MemberList;
  /** Undefined until they have loaded. */
  members?: Collaborator[];
  error: unknown;
}

export function PeopleWithAccess({
  list,
  members,
  error,
}: PeopleWithAccessProps) {
  const user = useUser();
  const queryClient = useQueryClient();
  const change = useMutation({
    mutationFn: ({ userId, to }: { userId: string; to: string }) => {
      const params = { id: list.id, userId };
      return to === REMOVE
        ? api(listsApi.deleteListCollaborator, { params })
        : api(listsApi.updateListCollaborator, {
            params,
            body: { permissionLevel: to as PermissionLevelEnum },
          });
    },
    // Also after a failure, which can mean they had already left.
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: ["lists", list.id, "collaborators"],
      }),
  });
  const failure = change.isError
    ? errorMessage(change.error, "Failed to change their access")
    : error
      ? errorMessage(error, "Failed to load the people on this list")
      : null;

  const choose = ({ userId, username, permissionLevel }: Collaborator, to: string) => {
    if (to === permissionLevel) return;
    if (to === REMOVE && !confirm(`Remove ${username} from this list?`)) return;
    change.mutate({ userId, to });
  };

  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-medium text-gray-200">People with Access</h3>
      {failure && (
        <p role="alert" className="text-sm text-red-400">
          {failure}
        </p>
      )}
      <ul className="divide-y divide-gray-800">
        <Person
          username={list.ownerUsername}
          picture={list.ownerProfilePictureUrl}
          isYou={list.ownerId === user?.id}
        >
          Owner
        </Person>
        {members?.map((member) => (
          <Person
            key={member.userId}
            username={member.username}
            picture={member.profilePictureUrl}
            isYou={member.userId === user?.id}
          >
            {list.access === "owner" ? (
              <Dropdown
                className="w-30"
                ariaLabel={`Access for ${member.username}`}
                options={[...ROLE_OPTIONS, { key: REMOVE, label: "Remove" }]}
                selectedKey={member.permissionLevel}
                isDisabled={change.isPending}
                onSelectionChange={(key) => key && choose(member, String(key))}
              />
            ) : (
              ROLE_LABELS[member.permissionLevel]
            )}
          </Person>
        ))}
      </ul>
      {!members && !error && <LoadingSpinner size="sm" />}
    </section>
  );
}

function Person({
  username,
  picture,
  isYou,
  children,
}: {
  username: string;
  picture?: string | null;
  isYou: boolean;
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 py-2.5 text-sm text-gray-400">
      <ProfileImage
        username={username}
        src={picture}
        size="md"
        className="flex-none"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-gray-100">{username}</p>
        {isYou && <p className="text-xs">You</p>}
      </div>
      {children}
    </li>
  );
}
