import { Suspense } from "react";

import { ContentCardSkeleton } from "@/components/content/ContentCardSkeleton";
import TrendingStrip from "@/components/content/TrendingStrip";
import { SearchClient } from "@/components/search/SearchClient";
import { getTimezoneDateKey } from "@/lib/time";

import { requireUser } from "../../requireUser";

interface SearchPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const query = new URLSearchParams(
    Object.entries(await searchParams).flatMap(([key, value]) =>
      [value ?? []].flat().map((item) => [key, item]),
    ),
  ).toString();
  const user = await requireUser(query ? `/search?${query}` : "/search");
  const today = getTimezoneDateKey(new Date(), user.timezone);

  return (
    <SearchClient thisYear={Number(today.slice(0, 4))}>
      <Suspense
        fallback={Array.from({ length: 20 }).map((_, i) => (
          <ContentCardSkeleton key={i} index={i} />
        ))}
      >
        <TrendingStrip items={20} userId={user.id} />
      </Suspense>
    </SearchClient>
  );
}
