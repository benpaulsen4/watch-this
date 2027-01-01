"use client";

import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import { TrendingUp } from "lucide-react";
import { useRef } from "react";

import { SearchInput } from "@/components/search/SearchInput";
import { Button } from "@/components/ui/Button";
import { useDiscoverFilters } from "@/hooks/useDiscoverFilters";
import { api } from "@/lib/api/client";
import type { TMDBContent } from "@/lib/content-status/types";
import {
  filterParams,
  isFiltered,
  NO_FILTERS,
  withType,
} from "@/lib/discover/filters";
import * as tmdbApi from "@/lib/tmdb/contract";
import { cn } from "@/lib/utils";

import { ContentCard } from "../content/ContentCard";
import { PosterGrid } from "../content/PosterGrid";
import { TypeFilter } from "../content/TypeFilter";
import { useStreamingPreferences } from "../providers/AuthProvider";
import { PageHeading } from "../shell/PageHeading";
import { DesktopFilters } from "./DesktopFilters";
import { describeResults } from "./options";
import { PhoneFilters } from "./PhoneFilters";

const titleKey = ({ contentType, tmdbId }: TMDBContent) =>
  `${contentType}-${tmdbId}`;

/** Popularity moves between requests, so a page can repeat a title. */
const withoutRepeats = (titles: TMDBContent[]) => [
  ...new Map(titles.map((title) => [titleKey(title), title])).values(),
];

/** Names of the services saved for the user's country, once known. */
function useSavedServices(): string[] | undefined {
  const { streamingPreferences } = useStreamingPreferences();
  return streamingPreferences?.providers
    .filter(({ region }) => region === streamingPreferences.country?.toUpperCase())
    .map(({ name }) => name ?? "Unnamed service");
}

export interface SearchClientProps {
  /** In the user's time zone. */
  thisYear: number;
  children: React.ReactNode;
}

export function SearchClient({ thisYear, children }: SearchClientProps) {
  const address = useDiscoverFilters();
  const { setFilters, search, setSearch } = address;
  const services = useSavedServices();
  // The server ignores it too, when there are no services to filter by.
  const filters = {
    ...address.filters,
    services: address.filters.services && services?.length !== 0,
  };
  const { type, ...params } = filterParams(filters);

  const discovered = useInfiniteQuery({
    queryKey: ["tmdb", "discover", { type, ...params }],
    enabled: !search,
    queryFn: ({ pageParam, signal }) =>
      api(
        tmdbApi.discoverContent,
        { query: { type, ...params, page: pageParam } },
        { signal },
      ),
    initialPageParam: 1,
    getNextPageParam: ({ page, totalPages }) =>
      page < totalPages ? page + 1 : undefined,
    placeholderData: keepPreviousData,
  });
  const found = useQuery({
    queryKey: ["tmdb", "search", { search, type: filters.type }],
    enabled: !!search,
    queryFn: ({ signal }) =>
      api(
        tmdbApi.searchContent,
        { query: { q: search, type: filters.type } },
        { signal },
      ),
    // The same search with another type: dim these until it arrives.
    placeholderData: (previous, query) =>
      query?.queryKey[2]?.search === search ? previous : undefined,
  });

  const { isPending, isPlaceholderData, refetch } = search ? found : discovered;
  const titles = search
    ? found.data?.results
    : discovered.data &&
      withoutRepeats(discovered.data.pages.flatMap(({ results }) => results));
  const filtered = isFiltered(filters);
  const showsTrending = !search && !filtered && filters.sort === "popular";
  const resultsRef = useRef<HTMLElement>(null);
  // For buttons that remove themselves, and would take the focus with them.
  const focusResults = () => resultsRef.current?.focus();

  const controls = {
    filters,
    onChange: setFilters,
    thisYear,
    services,
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeading title="Discover" />

      <div className="mb-4">
        <SearchInput
          value={search}
          onSearch={setSearch}
          placeholder="Search movies and TV shows..."
          aria-label="Search movies and TV shows"
          loading={!!search && found.isFetching}
        />
      </div>

      <div className="mb-8">
        {search ? (
          <div className="flex">
            <TypeFilter
              value={filters.type}
              onChange={(next) => setFilters(withType(filters, next))}
            />
          </div>
        ) : (
          <>
            <div className="hidden md:block">
              <DesktopFilters {...controls} />
            </div>
            <div className="md:hidden">
              <PhoneFilters {...controls} />
            </div>
          </>
        )}
      </div>

      <section ref={resultsRef} tabIndex={-1} className="outline-none">
        {search && (
          <h2 className="mb-6 text-xl font-semibold text-gray-100">
            Search Results for “{search}”
          </h2>
        )}
        {/* Always mounted, or screen readers miss the changes. */}
        <p role="status" className="sr-only">
          {titles &&
            !isPlaceholderData &&
            `${titles.length} ${titles.length === 1 ? "title" : "titles"} shown: ${describeResults(filters, search)}`}
        </p>

        {titles?.length ? (
          <div
            className={cn(
              "transition-opacity",
              isPlaceholderData && "opacity-50",
            )}
          >
            <PosterGrid>
              {titles.map((title, index) => (
                <ContentCard
                  key={titleKey(title)}
                  content={title}
                  className="card-in"
                  style={{ "--i": index } as React.CSSProperties}
                />
              ))}
            </PosterGrid>

            {!search && discovered.hasNextPage && (
              <div className="mt-8 flex flex-col items-center gap-3">
                {discovered.isFetchNextPageError && (
                  <p role="alert" className="text-sm text-red-400">
                    Couldn&apos;t load more. Please try again.
                  </p>
                )}
                <Button
                  onClick={() => void discovered.fetchNextPage()}
                  variant="outline"
                  loading={discovered.isFetchingNextPage}
                >
                  Load More
                </Button>
              </div>
            )}
          </div>
        ) : isPending || isPlaceholderData ? (
          <PosterGrid skeletonCount={20} />
        ) : titles ? (
          <NoTitles
            search={search}
            onClear={
              filtered
                ? () => {
                    setFilters({ ...NO_FILTERS, sort: filters.sort });
                    focusResults();
                  }
                : undefined
            }
          />
        ) : (
          <div className="py-12 text-center">
            <p role="alert" className="mb-4 text-gray-300">
              Couldn&apos;t load titles
            </p>
            <Button
              variant="outline"
              onClick={() => {
                void refetch();
                focusResults();
              }}
            >
              Try Again
            </Button>
          </div>
        )}
      </section>

      {showsTrending && children && (
        <section className="mt-12">
          <div className="mb-6 flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-red-400" />
            <h2 className="text-xl font-semibold text-gray-100">
              Trending Today
            </h2>
          </div>
          <PosterGrid>{children}</PosterGrid>
        </section>
      )}
    </main>
  );
}

function NoTitles({
  search,
  onClear,
}: {
  search: string;
  /** Left out when no filter is on. */
  onClear?: () => void;
}) {
  if (search) {
    return (
      <p className="py-12 text-center text-gray-400">
        No results found for “{search}”
      </p>
    );
  }
  return (
    <div className="py-12 text-center">
      <p className="mb-1 font-semibold text-gray-100">
        Nothing matches those filters
      </p>
      <p className="mb-4 text-gray-400">Remove one or two and try again.</p>
      {onClear && (
        <Button variant="outline" onClick={onClear}>
          Clear All
        </Button>
      )}
    </div>
  );
}
