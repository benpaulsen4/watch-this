import Link from "next/link";
import { Suspense } from "react";

import { ActivityFeed } from "@/components/activity/ActivityFeed";
import { PosterGrid } from "@/components/content/PosterGrid";
import TrendingStrip from "@/components/content/TrendingStrip";
import { ForYou } from "@/components/for-you/ForYou";
import { SeriesFinaleBanner } from "@/components/series-finale/SeriesFinaleBanner";
import { Button } from "@/components/ui/Button";

import { requireUser } from "../../requireUser";

// Six cards would leave a half-empty second row in the four-column grid.
const TRENDING = "md:max-xl:[&>*:nth-child(n+5)]:hidden";

export default async function DashboardPage() {
  const user = await requireUser("/dashboard");

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <SeriesFinaleBanner />

      <ForYou />

      {/* Activity Feed */}
      <section className="mb-10 empty:hidden">
        <ActivityFeed currentUsername={user.username} />
      </section>

      {/* Trending Content */}
      <section>
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl font-bold text-gray-100">Trending Today</h2>
          <Button variant="outline" asChild>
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
  );
}
