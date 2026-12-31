"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Link, UserPlus } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Dropdown } from "@/components/ui/Dropdown";
import { Input } from "@/components/ui/Input";
import { api, errorMessage } from "@/lib/api/client";
import { PermissionLevel, type PermissionLevelEnum } from "@/lib/db/schema";
import { createListCollaborator } from "@/lib/lists/contract";

import { ROLE_LABELS } from "./wording";

export const ROLE_OPTIONS = [
  PermissionLevel.COLLABORATOR,
  PermissionLevel.VIEWER,
].map((level) => ({ key: level, label: ROLE_LABELS[level] }));

interface InvitePeopleProps {
  listId: string;
  onAdded: () => void;
  onNewInvite: () => void;
}

export function InvitePeople({ listId, onAdded, onNewInvite }: InvitePeopleProps) {
  const queryClient = useQueryClient();
  const [username, setUsername] = useState("");
  const [permissionLevel, setPermissionLevel] = useState<PermissionLevelEnum>(
    PermissionLevel.COLLABORATOR,
  );
  const add = useMutation({
    mutationFn: (added: string) =>
      api(createListCollaborator, {
        params: { id: listId },
        body: { username: added, permissionLevel },
      }),
    onSuccess: (_data, added) => {
      // Unless they have started on the next name.
      setUsername((now) => (now.trim() === added ? "" : now));
      onAdded();
      return queryClient.invalidateQueries({
        queryKey: ["lists", listId, "collaborators"],
      });
    },
  });

  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-medium text-gray-200">Invite People</h3>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const added = username.trim();
          if (added && !add.isPending) add.mutate(added);
        }}
      >
        <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
          <Input
            placeholder="Enter username"
            aria-label="Username"
            autoCapitalize="none"
            autoComplete="off"
            value={username}
            onChange={(event) => {
              setUsername(event.target.value);
              add.reset();
            }}
          />
        </div>
        <Dropdown
          className="flex-1 sm:w-30 sm:flex-none"
          ariaLabel="Access"
          options={ROLE_OPTIONS}
          selectedKey={permissionLevel}
          onSelectionChange={(key) =>
            key && setPermissionLevel(key as PermissionLevelEnum)
          }
        />
        <Button type="submit" disabled={!username.trim()} loading={add.isPending}>
          <UserPlus aria-hidden="true" className="mr-2 h-4 w-4" />
          Add
        </Button>
      </form>
      {add.isError && (
        <p role="alert" className="text-sm text-red-400">
          {errorMessage(add.error, "Failed to add them")}
        </p>
      )}

      <button
        type="button"
        onClick={onNewInvite}
        className="flex items-center gap-3 rounded-lg border border-gray-700 bg-gray-800 p-3 text-left transition-colors outline-none hover:border-gray-600 focus-visible:ring-2 focus-visible:ring-red-500"
      >
        <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-red-600/20">
          <Link aria-hidden="true" className="h-5 w-5 text-red-400" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-gray-100">
            Create an Invite Link
          </span>
          <span className="block text-xs text-gray-300">
            Send a link or QR code.
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="h-5 w-5 text-gray-400" />
      </button>
    </section>
  );
}
