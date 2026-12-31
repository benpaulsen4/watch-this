import { Link2Off } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { cache } from "react";

import { EntryPage } from "@/components/entry/EntryPage";
import { EntryPosters } from "@/components/entry/EntryPosters";
import { InviteDetails } from "@/components/invites/InviteDetails";
import { JoinInvite } from "@/components/invites/JoinInvite";
import { Button } from "@/components/ui/Button";
import { getSessionUser } from "@/lib/auth/session-user";
import { getInvitePreview } from "@/lib/lists/invites";

interface InvitePageProps {
  params: Promise<{ token: string }>;
}

/** Shared by the page and its metadata, so one render reads the invite once. */
const loadInvite = cache(async (token: string) => {
  const user = await getSessionUser();
  return getInvitePreview(user?.id ?? null, token);
});

export async function generateMetadata({
  params,
}: InvitePageProps): Promise<Metadata> {
  const { token } = await params;
  const robots = { index: false, follow: false };

  // The address holds the token, so requests from here send only the origin.
  const referrer = "strict-origin";

  const invite = await loadInvite(token);
  if (invite.state !== "open") {
    return { title: "Invite | WatchThis", robots, referrer };
  }

  const title = `Join "${invite.listName}" on WatchThis`;
  const description = `${invite.ownerUsername} invited you.`;
  // Replacing openGraph drops the site's image, so it is named again.
  const images = "/opengraph-image";
  return {
    title,
    description,
    robots,
    referrer,
    openGraph: {
      title,
      description,
      images,
      siteName: "WatchThis",
      type: "website",
    },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

export default async function InvitePage({ params }: InvitePageProps) {
  const { token } = await params;
  const user = await getSessionUser();
  const homeHref = user ? "/dashboard" : "/";

  const invite = await loadInvite(token);
  if (invite.state === "member") redirect(`/lists/${invite.listId}`);

  if (invite.state === "invalid") {
    return (
      <EntryPage
        homeHref={homeHref}
        className="m-auto max-w-75 items-center gap-4 text-center"
      >
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-gray-800">
          <Link2Off aria-hidden="true" className="h-8 w-8 text-gray-400" />
        </span>
        <div>
          <h1 className="mb-2 text-xl font-medium text-gray-300">
            This invite no longer works
          </h1>
          <p className="text-gray-400">
            It may have expired, been used up or been revoked. Ask whoever sent
            it for a new one.
          </p>
        </div>
        <Button variant="outline" asChild>
          <Link href={homeHref}>Go to WatchThis</Link>
        </Button>
      </EntryPage>
    );
  }

  const back = `redirect=${encodeURIComponent(`/invite/${token}`)}`;

  return (
    <EntryPage
      homeHref={homeHref}
      posters={<EntryPosters posterPaths={invite.posterPaths} phone="row" />}
      className="gap-6 max-md:flex-1 md:max-w-130 md:flex-1 md:gap-8"
    >
      <InviteDetails invite={invite} />
      {user ? (
        <JoinInvite token={token} username={user.username} />
      ) : (
        <div className="flex flex-col gap-3 max-md:mt-auto lg:flex-row lg:*:flex-1">
          <Button size="lg" asChild>
            <Link href={`/auth?mode=register&${back}`}>
              Create Account to Join
            </Link>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <Link href={`/auth?${back}`}>I Have an Account</Link>
          </Button>
        </div>
      )}
    </EntryPage>
  );
}
