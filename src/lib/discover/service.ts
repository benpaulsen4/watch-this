import { and, eq } from "drizzle-orm";

import { mapAllWithContentStatus } from "@/lib/content-status/service";
import type { TMDBContentSearchResult } from "@/lib/content-status/types";
import { db, type User, userStreamingProviders } from "@/lib/db";
import { getTimezoneDateKey } from "@/lib/time";
import {
  type DiscoverParams,
  tmdbClient,
  type TMDBMovie,
  type TMDBTVShow,
} from "@/lib/tmdb/client";
import { TMDB_MAX_PAGE } from "@/lib/tmdb/limits";

import { type DiscoverFilters, releasedRange } from "./filters";
import { genreId } from "./genres";

// Without these, Top Rated is led by titles with one vote, and Newest by
// titles nobody has seen.
const MIN_VOTES = { popular: undefined, rated: 200, newest: 10 };

const releaseDate = (title: TMDBMovie | TMDBTVShow) =>
  ("title" in title ? title.release_date : title.first_air_date) ?? "";

const COMPARE: Record<
  DiscoverFilters["sort"],
  (a: TMDBMovie | TMDBTVShow, b: TMDBMovie | TMDBTVShow) => number
> = {
  popular: (a, b) => b.popularity - a.popularity,
  rated: (a, b) => b.vote_average - a.vote_average,
  newest: (a, b) => releaseDate(b).localeCompare(releaseDate(a)),
};

/** The saved services for the user's country, or undefined if there are none. */
export async function getSavedServices(
  user: Pick<User, "id" | "country">,
): Promise<DiscoverParams["services"]> {
  const country = user.country?.toUpperCase();
  if (!country) return undefined;
  const rows = await db
    .select({ id: userStreamingProviders.providerId })
    .from(userStreamingProviders)
    .where(
      and(
        eq(userStreamingProviders.userId, user.id),
        eq(userStreamingProviders.region, country),
      ),
    );
  return rows.length ? { country, ids: rows.map(({ id }) => id) } : undefined;
}

/** One page of titles. With both types, a page of each is merged by the sort. */
export async function discover(
  user: Pick<User, "id" | "country" | "timezone">,
  filters: DiscoverFilters,
  page: number,
): Promise<TMDBContentSearchResult> {
  const { genres, released, services, sort } = filters;
  const today = getTimezoneDateKey(new Date(), user.timezone);
  const range = released
    ? releasedRange(released, Number(today.slice(0, 4)))
    : undefined;
  const notAfterToday = range && range.to < today ? range.to : today;

  const shared: DiscoverParams = {
    page,
    match: "any",
    released: sort === "newest" ? { ...range, to: notAfterToday } : range,
    minVotes: MIN_VOTES[sort],
    services: services ? await getSavedServices(user) : undefined,
  };
  const idsFor = (type: "movie" | "tv") =>
    genres.flatMap((genre) => genreId(genre, type) ?? []);
  // Asking without the genres would find every title of the type.
  const isSearched = (type: "movie" | "tv") =>
    (filters.type === "all" || filters.type === type) &&
    (genres.length === 0 || idsFor(type).length > 0);

  const found = await Promise.all([
    ...(isSearched("movie")
      ? [
          tmdbClient.discoverMovies({
            ...shared,
            withGenres: idsFor("movie"),
            sortBy: {
              popular: "popularity.desc",
              rated: "vote_average.desc",
              newest: "primary_release_date.desc",
            }[sort],
          }),
        ]
      : []),
    ...(isSearched("tv")
      ? [
          tmdbClient.discoverTVShows({
            ...shared,
            withGenres: idsFor("tv"),
            sortBy: {
              popular: "popularity.desc",
              rated: "vote_average.desc",
              newest: "first_air_date.desc",
            }[sort],
          }),
        ]
      : []),
  ]);

  const titles = found.flatMap(({ results }) => results ?? []);
  if (found.length > 1) titles.sort(COMPARE[sort]);
  return {
    page,
    results: await mapAllWithContentStatus(titles, user.id),
    totalPages: Math.min(
      TMDB_MAX_PAGE,
      Math.max(0, ...found.map(({ total_pages }) => total_pages)),
    ),
    totalResults: found.reduce((sum, { total_results }) => sum + total_results, 0),
  };
}
