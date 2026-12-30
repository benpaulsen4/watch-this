import { List, Search } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { ActivityFeed } from "@/components/activity/ActivityFeed";
import { PosterGrid } from "@/components/content/PosterGrid";
import TrendingStrip from "@/components/content/TrendingStrip";
import { SeriesFinaleBanner } from "@/components/series-finale/SeriesFinaleBanner";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { ProfileImage } from "@/components/ui/ProfileImage";

import { requireUser } from "../requireUser";

// Six cards would leave a half-empty second row in the four-column grid.
const TRENDING = "md:max-xl:[&>*:nth-child(n+5)]:hidden";

export default async function DashboardPage() {
  const user = await requireUser("/dashboard");

  return (
    <div className="min-h-screen bg-gray-950">
      <PageHeader>
        <Button variant="outline" size="sm" asChild>
          <Link href="/lists" aria-label="My Lists">
            <List className="h-4 w-4" />
            <span className="ml-2 hidden sm:block">My Lists</span>
          </Link>
        </Button>
        <Button variant="outline" size="sm" asChild>
          <Link href="/search" aria-label="Discover">
            <Search className="h-4 w-4" />
            <span className="ml-2 hidden sm:block">Discover</span>
          </Link>
        </Button>
        <Button variant="secondary" className="px-2 h-12" asChild>
          <Link href="/profile" aria-label={`Profile for ${user.username}`}>
            <ProfileImage
              src={user.profilePictureUrl}
              username={user.username}
              size="sm"
            />
            <span className="ml-2 hidden sm:block">{user.username}</span>
          </Link>
        </Button>
      </PageHeader>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <SeriesFinaleBanner />

        {/* Activity Feed */}
        <section className="mb-8">
          <ActivityFeed currentUsername={user.username} />
        </section>

        {/* Trending Content */}
        <section>
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-bold text-gray-100">Trending Today</h2>
            <Button variant="outline" size="sm" asChild>
              <Link href="/search">View All</Link>
            </Button>
          </div>

          <Suspense
            fallback={<PosterGrid skeletonCount={6} className={TRENDING} />}
          >
            <PosterGrid className={TRENDING}>
              <TrendingStrip items={6} userId={user.id} />
            </PosterGrid>
          </Suspense>
        </section>
      </main>
    </div>
  );
}
