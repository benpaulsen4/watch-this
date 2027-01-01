"use client";

import { useMutation } from "@tanstack/react-query";
import { Eye, Link, type LucideIcon, Minus, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { Radio, RadioGroup } from "react-aria-components";

import { Button } from "@/components/ui/Button";
import { api, errorMessage } from "@/lib/api/client";
import { PermissionLevel, type PermissionLevelEnum } from "@/lib/db/schema";
import { createInvite } from "@/lib/lists/contract";
import type { ListInvite } from "@/lib/lists/types";
import { cn } from "@/lib/utils";

import { ROLE_LABELS } from "./wording";

const MAX_PEOPLE = 25;

const ROLES: {
  level: PermissionLevelEnum;
  icon: LucideIcon;
  description: string;
}[] = [
  {
    level: PermissionLevel.COLLABORATOR,
    icon: Pencil,
    description: "Add and remove items",
  },
  {
    level: PermissionLevel.VIEWER,
    icon: Eye,
    description: "See the list only",
  },
];

interface NewInviteProps {
  listId: string;
  onCreated: (invite: ListInvite) => void;
}

export function NewInvite({ listId, onCreated }: NewInviteProps) {
  const [permissionLevel, setPermissionLevel] = useState<PermissionLevelEnum>(
    PermissionLevel.COLLABORATOR,
  );
  const [maxUses, setMaxUses] = useState(1);
  const create = useMutation({
    mutationFn: () =>
      api(createInvite, {
        params: { id: listId },
        body: { permissionLevel, maxUses },
      }),
    onSuccess: ({ invite }) => onCreated(invite),
  });

  return (
    <div className="flex flex-col gap-6">
      {create.isError && (
        <p role="alert" className="text-sm text-red-400">
          {errorMessage(create.error, "Failed to create the invite link")}
        </p>
      )}

      <section className="flex flex-col gap-3">
        <h3 id="new-invite-role" className="text-sm font-medium text-gray-200">
          People Who Join
        </h3>
        <RadioGroup
          aria-labelledby="new-invite-role"
          value={permissionLevel}
          onChange={(level) => setPermissionLevel(level as PermissionLevelEnum)}
          className="flex gap-3"
        >
          {ROLES.map(({ level, icon: Icon, description }) => (
            <Radio
              key={level}
              value={level}
              className={({ isSelected, isFocusVisible }) =>
                cn(
                  "min-w-0 flex-1 cursor-pointer rounded-lg border p-3",
                  isSelected
                    ? "border-red-500/30 bg-red-500/20 text-red-400"
                    : "border-gray-700 text-gray-100 hover:bg-gray-800",
                  isFocusVisible && "ring-2 ring-red-500",
                )
              }
            >
              <span className="flex items-center gap-2 text-sm font-medium">
                <Icon aria-hidden="true" className="h-4 w-4" />
                {ROLE_LABELS[level]}
              </span>
              <span className="mt-1 block text-xs text-gray-300">
                {description}
              </span>
            </Radio>
          ))}
        </RadioGroup>
      </section>

      <section className="flex items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-medium text-gray-200">
            How many people can join
          </h3>
          <p className="text-xs text-gray-400">
            {maxUses === 1
              ? "Single use"
              : `Stops working after ${maxUses} people`}
          </p>
        </div>
        <div className="flex flex-none items-center rounded-lg border border-gray-600 p-0.5">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Fewer people"
            disabled={maxUses <= 1}
            onClick={() => setMaxUses((n) => n - 1)}
          >
            <Minus aria-hidden="true" className="h-4 w-4" />
          </Button>
          <output
            aria-label="People who can join"
            className="w-8 text-center font-semibold tabular-nums"
          >
            {maxUses}
          </output>
          <Button
            variant="ghost"
            size="icon"
            aria-label="More people"
            disabled={maxUses >= MAX_PEOPLE}
            onClick={() => setMaxUses((n) => n + 1)}
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
          </Button>
        </div>
      </section>

      <Button
        className="h-11"
        loading={create.isPending}
        onClick={() => create.mutate()}
      >
        <Link aria-hidden="true" className="mr-2 h-4 w-4" />
        Create Link
      </Button>
    </div>
  );
}
