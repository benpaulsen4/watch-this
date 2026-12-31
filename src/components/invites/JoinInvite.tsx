"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useRef } from "react";

import { useAuth } from "@/components/providers/AuthProvider";
import { Button } from "@/components/ui/Button";
import { useProgressRouter } from "@/hooks/useProgressRouter";
import { api, errorMessage, isApiError } from "@/lib/api/client";
import { isSignedOut } from "@/lib/auth/signed-out";
import { acceptInvite } from "@/lib/lists/contract";

interface JoinInviteProps {
  token: string;
  /** Who the server rendered the page for. */
  user: { id: string; username: string };
}

export function JoinInvite({ token, user }: JoinInviteProps) {
  const router = useProgressRouter();
  const auth = useAuth();

  // Going back can show the page as it was saved for someone who has since
  // signed out or switched account, and joining would add the wrong person.
  const outdated = !auth.loading && !auth.error && auth.user?.id !== user.id;
  const reloadedFor = useRef<string | null>(null);
  const { refreshSession } = auth;
  useEffect(() => {
    if (!outdated || reloadedFor.current === user.id) return;
    reloadedFor.current = user.id;
    // Either side can be the one that is behind.
    void refreshSession();
    router.refresh();
  }, [outdated, user.id, refreshSession, router]);

  const join = useMutation({
    mutationFn: () => api(acceptInvite, { params: { token } }),
    // Replaced, because going back to the invite would only lead here again.
    onSuccess: ({ listId }) => router.replace(`/lists/${listId}`),
    onError: (error) => {
      // The link stopped working or the session ended since the page loaded, so
      // show the page for that.
      const invalid =
        isApiError(error, acceptInvite) && error.code === "invalid";
      if (invalid || isSignedOut(error)) router.refresh();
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
        loading={join.isPending || join.isSuccess || outdated}
        onClick={() => join.mutate()}
      >
        Join List
      </Button>
      <Button variant="ghost" asChild>
        <Link href="/dashboard">Not Now</Link>
      </Button>
      {!outdated && (
        <p className="text-center text-xs text-gray-400">
          Signed in as {user.username}
        </p>
      )}
    </div>
  );
}
