"use client";

import { useMutation } from "@tanstack/react-query";
import { LogOut } from "lucide-react";

import { useUser } from "@/components/providers/AuthProvider";
import { Button } from "@/components/ui/Button";
import { api, errorMessage } from "@/lib/api/client";
import { deleteListCollaborator } from "@/lib/lists/contract";
import type { MemberList } from "@/lib/lists/types";

import { ignoreNotFound } from "./ignoreNotFound";

interface LeaveListProps {
  list: MemberList;
  onLeft: () => void;
}

export function LeaveList({ list, onLeft }: LeaveListProps) {
  const user = useUser();
  const leave = useMutation({
    // The owner can remove them first.
    mutationFn: (userId: string) =>
      ignoreNotFound(
        api(deleteListCollaborator, { params: { id: list.id, userId } }),
      ),
    onSuccess: onLeft,
  });

  return (
    <div className="flex flex-col gap-3 border-t border-gray-800 pt-4">
      {leave.isError && (
        <p role="alert" className="text-sm text-red-400">
          {errorMessage(leave.error, "Failed to leave the list")}
        </p>
      )}
      <div className="flex items-center justify-between gap-4">
        <p className="min-w-0 text-xs wrap-anywhere text-gray-400">
          Only {list.ownerUsername} can invite people.
        </p>
        <Button
          variant="destructive"
          className="flex-none"
          disabled={!user}
          loading={leave.isPending || leave.isSuccess}
          onClick={() => {
            if (user && confirm(`Leave "${list.name}"?`)) leave.mutate(user.id);
          }}
        >
          <LogOut aria-hidden="true" className="mr-2 h-4 w-4" />
          Leave List
        </Button>
      </div>
    </div>
  );
}
