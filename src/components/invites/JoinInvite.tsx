"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";

import { Button } from "@/components/ui/Button";
import { useProgressRouter } from "@/hooks/useProgressRouter";
import { api, errorMessage, isApiError } from "@/lib/api/client";
import { acceptInvite } from "@/lib/lists/contract";

interface JoinInviteProps {
  token: string;
  username: string;
}

export function JoinInvite({ token, username }: JoinInviteProps) {
  const router = useProgressRouter();
  const join = useMutation({
    mutationFn: () => api(acceptInvite, { params: { token } }),
    // Replaced, because going back to the invite would only lead here again.
    onSuccess: ({ listId }) => router.replace(`/lists/${listId}`),
    onError: (error) => {
      // The link stopped working since the page loaded, so show the page for that.
      if (isApiError(error, acceptInvite) && error.code === "invalid") {
        router.refresh();
      }
    },
  });

  return (
    <div className="flex flex-col gap-3 max-md:mt-auto">
      {join.isError && (
        <p role="alert" className="text-sm text-red-400">
          {errorMessage(join.error, "Failed to join the list")}
        </p>
      )}
      <Button
        size="lg"
        loading={join.isPending || join.isSuccess}
        onClick={() => join.mutate()}
      >
        Join List
      </Button>
      <Button variant="ghost" asChild>
        <Link href="/dashboard">Not Now</Link>
      </Button>
      <p className="text-center text-xs text-gray-400">
        Signed in as {username}
      </p>
    </div>
  );
}
