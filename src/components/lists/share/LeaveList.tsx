"use client";

import { useMutation } from "@tanstack/react-query";
import { LogOut } from "lucide-react";

import { useUser } from "@/components/providers/AuthProvider";
import { Button } from "@/components/ui/Button";
import { api, errorMessage, isApiError } from "@/lib/api/client";
import { deleteListCollaborator } from "@/lib/lists/contract";
import type { MemberList } from "@/lib/lists/types";

interface LeaveListProps {
  list: MemberList;
  onLeft: () => void;
}

export function LeaveList({ list, onLeft }: LeaveListProps) {
  const user = useUser();
  const leave = useMutation({
    mutationFn: (userId: string) =>
      api(deleteListCollaborator, { params: { id: list.id, userId } }),
    onSuccess: onLeft,
    onError: (error) => {
      // The owner removed them first.
      if (isApiError(error, deleteListCollaborator) && error.code === "notFound") {
        onLeft();
      }
    },
  });

  return (
    <div className="flex flex-col gap-3 border-t border-gray-800 pt-4">
      {leave.isError && (
        <p role="alert" className="text-sm text-red-400">
          {errorMessage(leave.error, "Failed to leave the list")}
        </p>
      )}
      <div className="flex items-center justify-between gap-4">
        <p className="text-xs text-gray-400">
          Only {list.ownerUsername} can invite people.
        </p>
        <Button
          variant="destructive"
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
