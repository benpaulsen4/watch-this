"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useRef } from "react";

import { useUser } from "@/components/providers/AuthProvider";
import { Dropdown } from "@/components/ui/Dropdown";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { ProfileImage } from "@/components/ui/ProfileImage";
import { api, errorMessage } from "@/lib/api/client";
import type { PermissionLevelEnum } from "@/lib/db/schema";
import * as listsApi from "@/lib/lists/contract";
import type { Collaborator, MemberList } from "@/lib/lists/types";

import { ignoreNotFound } from "./ignoreNotFound";
import { ROLE_OPTIONS } from "./InvitePeople";
import { ROLE_LABELS } from "./wording";

const REMOVE = "remove";

interface PeopleWithAccessProps {
  list: MemberList;
  /** Undefined until they have loaded. */
  members?: Collaborator[];
  error: unknown;
  hasActiveInvites: boolean;
  onRemoved: () => void;
}

export function PeopleWithAccess({
  list,
  members,
  error,
  hasActiveInvites,
  onRemoved,
}: PeopleWithAccessProps) {
  const user = useUser();
  const queryClient = useQueryClient();
  const titleId = useId();
  const section = useRef<HTMLElement>(null);
  const change = useMutation({
    mutationFn: ({
      userId,
      to,
    }: {
      userId: string;
      to: string;
    }): Promise<unknown> => {
      const params = { id: list.id, userId };
      return to === REMOVE
        ? ignoreNotFound(api(listsApi.deleteListCollaborator, { params }))
        : api(listsApi.updateListCollaborator, {
            params,
            body: { permissionLevel: to as PermissionLevelEnum },
          });
    },
    onSuccess: (_data, { to }) => {
      if (to !== REMOVE) return;
      onRemoved();
      // The menu that had focus is about to go.
      section.current?.focus();
    },
    // Awaited, so the menu keeps the new choice until the answer shows it.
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

  const shownAccess = ({ userId, permissionLevel }: Collaborator) =>
    change.isPending &&
    change.variables.userId === userId &&
    change.variables.to !== REMOVE
      ? change.variables.to
      : permissionLevel;

  const choose = (member: Collaborator, to: string) => {
    // Not a disabled menu, which would lose keyboard focus.
    if (change.isPending || to === member.permissionLevel) return;
    if (to === REMOVE) {
      const warning = hasActiveInvites
        ? " Active invite links still work, so revoke any they could use to come back."
        : "";
      if (!confirm(`Remove ${member.username} from this list?${warning}`)) return;
    }
    change.mutate({ userId: member.userId, to });
  };

  return (
    <section
      ref={section}
      aria-labelledby={titleId}
      tabIndex={-1}
      className="flex flex-col gap-3 outline-none"
    >
      <h3 id={titleId} className="text-sm font-medium text-gray-200">
        People with Access
      </h3>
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
                selectedKey={shownAccess(member)}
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
