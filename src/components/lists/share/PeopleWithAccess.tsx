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
          isYou={list.ownerId === user?.id}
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
              onRemoved={(movedOn) => {
                // The menu that had focus is about to go.
                if (!movedOn) section.current?.focus();
                onRemoved();
              }}
            />
          ) : (
            <Person
              key={member.userId}
              username={member.username}
              picture={member.profilePictureUrl}
              isYou={member.userId === user?.id}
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
  /** `movedOn` when they are already using something else in the dialog. */
  onRemoved: (movedOn: boolean) => void;
}) {
  const { userId, username, permissionLevel } = member;
  const queryClient = useQueryClient();
  const row = useRef<HTMLLIElement>(null);
  const change = useMutation({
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
      if (to !== REMOVE) return;
      const focused = document.activeElement;
      const dialog = row.current?.closest("[role=dialog]");
      onRemoved(
        !!dialog?.contains(focused) &&
          focused !== dialog &&
          !row.current?.contains(focused),
      );
    },
    // Awaited, so the menu keeps the new choice until the answer shows it.
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: ["lists", listId, "collaborators"],
      }),
  });
  const shown =
    change.isPending && change.variables !== REMOVE
      ? change.variables
      : permissionLevel;

  const choose = (to: string) => {
    if (to === shown) return;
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
      ref={row}
      username={username}
      picture={member.profilePictureUrl}
      isYou={false}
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
  ref,
  username,
  picture,
  isYou,
  error,
  children,
}: {
  ref?: React.Ref<HTMLLIElement>;
  username: string;
  picture?: string | null;
  isYou: boolean;
  error?: string | false;
  children: React.ReactNode;
}) {
  return (
    <li
      ref={ref}
      className="flex flex-wrap items-center gap-3 py-2.5 text-sm text-gray-400"
    >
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
      {error && (
        <p role="alert" className="basis-full text-red-400">
          {error}
        </p>
      )}
    </li>
  );
}
