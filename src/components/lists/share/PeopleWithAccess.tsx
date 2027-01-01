"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useLayoutEffect, useRef } from "react";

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
  /** Someone removed could come back with one. */
  mayHaveActiveInvites: boolean;
  onRemoved: () => void;
}

export function PeopleWithAccess({
  list,
  members,
  error,
  mayHaveActiveInvites,
  onRemoved,
}: PeopleWithAccessProps) {
  const user = useUser();
  const titleId = useId();
  const section = useRef<HTMLElement>(null);

  // Someone's row can go while its menu has focus.
  const count = members?.length ?? 0;
  const lastCount = useRef(count);
  useLayoutEffect(() => {
    const { activeElement } = document;
    const focusLost =
      activeElement === document.body ||
      activeElement?.getAttribute("role") === "dialog";
    if (count < lastCount.current && focusLost) section.current?.focus();
    lastCount.current = count;
  }, [count]);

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
      {!!error && (
        <p role="alert" className="text-sm text-red-400">
          {errorMessage(error, "Failed to load the people on this list")}
        </p>
      )}
      <ul className="divide-y divide-gray-800">
        <Person
          username={list.ownerUsername}
          picture={list.ownerProfilePictureUrl}
          note={list.ownerId === user?.id && "You"}
        >
          Owner
        </Person>
        {members?.map((member) =>
          list.access === "owner" ? (
            <ManagedMember
              key={member.userId}
              listId={list.id}
              member={member}
              mayHaveActiveInvites={mayHaveActiveInvites}
              onRemoved={onRemoved}
            />
          ) : (
            <Person
              key={member.userId}
              username={member.username}
              picture={member.profilePictureUrl}
              note={member.userId === user?.id && "You"}
            >
              {ROLE_LABELS[member.permissionLevel]}
            </Person>
          ),
        )}
      </ul>
      {!members && !error && <LoadingSpinner size="sm" />}
    </section>
  );
}

/** A member as the owner sees them, with a menu to change or end their access. */
function ManagedMember({
  listId,
  member,
  mayHaveActiveInvites,
  onRemoved,
}: {
  listId: string;
  member: Collaborator;
  mayHaveActiveInvites: boolean;
  onRemoved: () => void;
}) {
  const { userId, username, permissionLevel } = member;
  const queryClient = useQueryClient();
  const change = useMutation({
    // One at a time for each person, so the last choice is the one that stays.
    scope: { id: `member-${listId}-${userId}` },
    mutationFn: (to: string): Promise<unknown> => {
      const params = { id: listId, userId };
      return to === REMOVE
        ? ignoreNotFound(api(listsApi.deleteListCollaborator, { params }))
        : api(listsApi.updateListCollaborator, {
            params,
            body: { permissionLevel: to as PermissionLevelEnum },
          });
    },
    onSuccess: (_data, to) => {
      if (to === REMOVE) onRemoved();
    },
    // Awaited, so the menu keeps the new choice until the answer shows it.
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: ["lists", listId, "collaborators"],
      }),
  });
  const isRemoving = change.isPending && change.variables === REMOVE;
  const shown =
    change.isPending && !isRemoving ? change.variables : permissionLevel;

  const choose = (to: string) => {
    if (isRemoving || to === shown) return;
    if (to === REMOVE) {
      const warning = mayHaveActiveInvites
        ? " Any active invite links still work, so revoke those they could use to come back."
        : "";
      if (!confirm(`Remove ${username} from this list?${warning}`)) return;
    }
    change.mutate(to);
  };

  return (
    <Person
      username={username}
      picture={member.profilePictureUrl}
      note={isRemoving && "Removing…"}
      error={
        change.isError &&
        errorMessage(change.error, "Failed to change their access")
      }
    >
      <Dropdown
        className="w-30"
        ariaLabel={`Access for ${username}`}
        options={[...ROLE_OPTIONS, { key: REMOVE, label: "Remove" }]}
        selectedKey={shown}
        onSelectionChange={(key) => key && choose(String(key))}
      />
    </Person>
  );
}

function Person({
  username,
  picture,
  note,
  error,
  children,
}: {
  username: string;
  picture?: string | null;
  note?: string | false;
  error?: string | false;
  children: React.ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-3 py-2.5 text-sm text-gray-400">
      <ProfileImage
        username={username}
        src={picture}
        size="md"
        className="flex-none"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-gray-100">{username}</p>
        {note && <p className="text-xs">{note}</p>}
      </div>
      {children}
      {error && (
        <p role="alert" className="basis-full text-red-400">
          {error}
        </p>
      )}
    </li>
  );
}
