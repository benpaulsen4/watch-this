import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { AuthForm } from "@/components/auth/AuthForm";
import { PosterImage } from "@/components/content/PosterImage";
import { EntryPage } from "@/components/entry/EntryPage";
import {
  EntryPosters,
  EntryPostersSkeleton,
} from "@/components/entry/EntryPosters";
import { safeRedirect } from "@/lib/auth/safe-redirect";
import { getSessionUser } from "@/lib/auth/session-user";
import { getInvitePreview } from "@/lib/lists/invites";
import type { OpenInvite } from "@/lib/lists/types";
import { tmdbClient } from "@/lib/tmdb/client";
import { cn } from "@/lib/utils";

interface AuthPageProps {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({
  searchParams,
}: AuthPageProps): Promise<Metadata> {
  const registering = (await searchParams)?.mode === "register";
  return {
    title: `${registering ? "Create Account" : "Sign In"} | WatchThis`,
  };
}

/** The invite someone is on their way to, if it still works. */
async function inviteAt(path: string): Promise<OpenInvite | null> {
  const token = path.match(/^\/invite\/([\w-]+)(?:\?|$)/)?.[1];
  if (!token) return null;
  try {
    const invite = await getInvitePreview(null, token);
    return invite.state === "open" ? invite : null;
  } catch (error) {
    // Only decoration here, so signing in must still work. The database error's
    // own message lists the query's parameters, which include the token.
    const reason = (error instanceof Error && error.cause) || error;
    console.error("Failed to load the invite for the sign-in page:", reason);
    return null;
  }
}

async function trendingPosters(): Promise<string[]> {
  try {
    const { results } = await tmdbClient.getTrending();
    return results.flatMap(({ poster_path }) => poster_path ?? []);
  } catch (error) {
    console.error("Failed to load posters for the sign-in page:", error);
    return [];
  }
}

async function TrendingPosters() {
  return <EntryPosters posterPaths={await trendingPosters()} phone="fill" />;
}

export default async function AuthPage({ searchParams }: AuthPageProps) {
  const redirectTo = safeRedirect((await searchParams)?.redirect);
  if (await getSessionUser()) return redirect(redirectTo);

  const invite = await inviteAt(redirectTo);

  return (
    <EntryPage
      posters={
        invite ? (
          <EntryPosters posterPaths={invite.posterPaths} phone="hidden" />
        ) : (
          <Suspense fallback={<EntryPostersSkeleton phone="fill" />}>
            <TrendingPosters />
          </Suspense>
        )
      }
      // Posters fill the space above the form on phones. Without an invite they
      // may fail to load, so the form centres itself.
      className={cn("gap-6 md:w-100 md:flex-none", !invite && "max-md:my-auto")}
    >
      {invite && <JoiningStrip invite={invite} />}
      <AuthForm />
    </EntryPage>
  );
}

function JoiningStrip({ invite }: { invite: OpenInvite }) {
  const [posterPath] = invite.posterPaths;
  return (
    <div className="flex items-center gap-3 rounded-lg border border-gray-700 bg-gray-800/50 p-3">
      {posterPath && (
        <PosterImage
          posterPath={posterPath}
          title=""
          className="h-13 w-9 flex-none rounded-md object-cover"
        />
      )}
      <div className="min-w-0">
        <p className="truncate text-xs text-gray-300">
          Joining {invite.ownerUsername}&apos;s list
        </p>
        <p className="truncate text-sm font-medium text-gray-100">
          {invite.listName}
        </p>
      </div>
    </div>
  );
}
