"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import Modal from "@/components/ui/Modal";
import { api, errorMessage } from "@/lib/api/client";
import * as listsApi from "@/lib/lists/contract";
import type { ListInvite, MemberList } from "@/lib/lists/types";

import { ActiveInvites } from "./ActiveInvites";
import { InviteLink } from "./InviteLink";
import { InvitePeople } from "./InvitePeople";
import { LeaveList } from "./LeaveList";
import { NewInvite } from "./NewInvite";
import { PeopleWithAccess } from "./PeopleWithAccess";
import { PublicLink, PublicLinkForMember, usePublicLink } from "./PublicLink";
import { ROLE_LABELS } from "./wording";

const REFRESH_MS = 5000;

type View = { name: "main" } | { name: "new" } | { name: "invite"; id: string };
const MAIN: View = { name: "main" };

interface ShareListModalProps {
  isOpen: boolean;
  onClose: () => void;
  list: MemberList;
  onPublicChange: (isPublic: boolean) => void;
  /** Someone was added, removed or joined since the page loaded. */
  onMembersChange: () => void;
  onLeft: () => void;
}

export function ShareListModal({
  isOpen,
  onClose,
  list,
  onPublicChange,
  onMembersChange,
  onLeft,
}: ShareListModalProps) {
  const isOwner = list.access === "owner";
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>(MAIN);
  const savePublic = usePublicLink(list.id, onPublicChange);

  // Reset on opening, so the closing animation keeps the view it had.
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) setView(MAIN);
  }

  // Someone may be scanning the code in person, so their joining shows up.
  const refetchInterval = view.name === "invite" && REFRESH_MS;
  const membersQuery = useQuery({
    queryKey: ["lists", list.id, "collaborators"],
    enabled: isOpen,
    refetchInterval,
    queryFn: ({ signal }) =>
      api(
        listsApi.listListCollaborators,
        { params: { id: list.id } },
        { signal },
      ),
  });
  const invitesKey = ["lists", list.id, "invites"];
  const invitesQuery = useQuery({
    queryKey: invitesKey,
    enabled: isOpen && isOwner,
    refetchInterval,
    queryFn: ({ signal }) =>
      api(listsApi.listInvites, { params: { id: list.id } }, { signal }),
  });
  const invites = invitesQuery.data?.invites ?? [];
  const activeInvites = invites.filter(({ uses, maxUses }) => uses < maxUses);

  const changeInvites = async (change: (before: ListInvite[]) => ListInvite[]) => {
    // An answer already on its way would undo the change.
    await queryClient.cancelQueries({ queryKey: invitesKey });
    queryClient.setQueryData<{ invites: ListInvite[] }>(invitesKey, (data) => ({
      invites: change(data?.invites ?? []),
    }));
    // The list changed here can have been incomplete.
    void queryClient.invalidateQueries({ queryKey: invitesKey });
  };

  const invite =
    view.name === "invite" && invites.find(({ id }) => id === view.id);
  // Revoked, here or elsewhere, or expired: nothing is left to show.
  if (view.name === "invite" && !invite) setView(MAIN);

  const content = useRef<HTMLDivElement>(null);
  const focusedView = useRef(view.name);
  useEffect(() => {
    if (focusedView.current === view.name) return;
    focusedView.current = view.name;
    // The button that changed the view is gone, and focus with it.
    content.current?.focus();
  }, [view.name]);

  const close = () => {
    const members = membersQuery.data?.collaborators.length;
    if (members !== undefined && members !== list.collaborators) {
      onMembersChange();
    }
    if (savePublic.isError) savePublic.reset();
    onClose();
  };

  const titles = {
    main: { title: "Share List", subtitle: list.name },
    new: { title: "New Invite Link", subtitle: list.name },
    invite: {
      title: "Invite Link",
      subtitle: `${list.name} · ${invite ? ROLE_LABELS[invite.permissionLevel] : ""}`,
    },
  };
  const { title, subtitle } = titles[view.name];

  return (
    <Modal
      isOpen={isOpen}
      onClose={close}
      onBack={view.name === "main" ? undefined : () => setView(MAIN)}
      title={title}
      subtitle={subtitle}
      size="md"
    >
      <div
        ref={content}
        role="group"
        aria-label={title}
        tabIndex={-1}
        className="flex flex-col gap-6 outline-none"
      >
        {view.name === "new" && (
          <NewInvite
            listId={list.id}
            onCreated={async (created) => {
              await changeInvites((before) => [...before, created]);
              // Unless they went back while it was being made.
              setView((now) =>
                now.name === "new" ? { name: "invite", id: created.id } : now,
              );
            }}
          />
        )}

        {invite && (
          <InviteLink
            listId={list.id}
            listName={list.name}
            invite={invite}
            onRevoked={() =>
              changeInvites((before) =>
                before.filter(({ id }) => id !== invite.id),
              )
            }
          />
        )}

        {view.name === "main" && (
          <>
            {isOwner && (
              <InvitePeople
                listId={list.id}
                onAdded={onMembersChange}
                onNewInvite={() => setView({ name: "new" })}
              />
            )}
            <PeopleWithAccess
              list={list}
              members={membersQuery.data?.collaborators}
              error={membersQuery.error}
              mayHaveActiveInvites={
                !invitesQuery.isSuccess || activeInvites.length > 0
              }
              onRemoved={onMembersChange}
            />
            {invitesQuery.isError && (
              <p role="alert" className="text-sm text-red-400">
                {errorMessage(
                  invitesQuery.error,
                  "Failed to load the invite links",
                )}
              </p>
            )}
            <ActiveInvites
              invites={activeInvites}
              onShow={({ id }) => setView({ name: "invite", id })}
            />
            {isOwner ? (
              <PublicLink
                listId={list.id}
                isPublic={list.isPublic}
                save={savePublic}
              />
            ) : (
              <>
                {list.isPublic && <PublicLinkForMember listId={list.id} />}
                <LeaveList list={list} onLeft={onLeft} />
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
