import { and, eq, inArray, or, sql } from "drizzle-orm";

import { getAllCachedContent } from "@/lib/tmdb/cache-utils";
import { tmdbClient } from "@/lib/tmdb/client";

import type { TMDBCache } from "../db";
import {
  ContentType,
  ContentTypeEnum,
  db,
  listItems,
  listRecommendationsCache,
  ListType,
  tmdbCache,
} from "../db";
import { isMemberList } from "./access";
import { getList } from "./service";

// `runtime` is deliberately optional here. The recommendations writer has no
// reason to know a film's length, and the Series Finale runtime cache is
// warmed by its own backfill, which looks for exactly these null rows.
type CacheEquivalent = Omit<
  TMDBCache,
  "id" | "createdAt" | "updatedAt" | "runtime"
> & { runtime?: number | null };
type RecommendationKey = { tmdbId: number; contentType: ContentTypeEnum };

function pickTopIdsByCount(tally: Map<number, number>): number[] {
  /* Suggested improvements:
 - Be smarter about the "top matches" than just picking the best 3
 - Ideally, look for matches which are _above_ the rest
 - That may mean picking only 2 if the 3rd best and beyond all have relatively low tallies
 - Or it may mean picking the top 5 if they're all above the average
 - Also, it makes sense to scale this based on the "commonality" of the input factor (ie only return 2 or 3 genres but maybe return 5+ keywords or cast members where matches are common)
 */

  const sorted = Array.from(tally.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);

  const take = Math.min(3, sorted.length);
  return sorted.slice(0, take);
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const i = nextIndex;
      nextIndex += 1;
      results[i] = await fn(items[i]!);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }).map(() =>
      worker(),
    ),
  );

  return results;
}

function getYearCutoffDate(years: number): Date {
  const d = new Date();
  d.setFullYear(d.getFullYear() - years);
  return d;
}

async function upsertTMDBCacheRows(items: CacheEquivalent[]): Promise<void> {
  for (const item of items) {
    await db
      .insert(tmdbCache)
      .values({
        tmdbId: item.tmdbId,
        contentType: item.contentType,
        title: item.title,
        overview: item.overview,
        posterPath: item.posterPath,
        backdropPath: item.backdropPath,
        releaseDate: item.releaseDate,
        voteAverage: item.voteAverage,
        voteCount: item.voteCount ?? 0,
        popularity: item.popularity,
        genreIds: item.genreIds ?? [],
        castIds: item.castIds ?? [],
        keywordIds: item.keywordIds ?? [],
        adult: item.adult ?? null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [tmdbCache.tmdbId, tmdbCache.contentType],
        set: {
          title: item.title,
          overview: item.overview,
          posterPath: item.posterPath,
          backdropPath: item.backdropPath,
          releaseDate: item.releaseDate,
          voteAverage: item.voteAverage,
          voteCount: item.voteCount ?? 0,
          popularity: item.popularity,
          genreIds: item.genreIds ?? [],
          castIds: item.castIds ?? [],
          keywordIds: item.keywordIds ?? [],
          adult: item.adult ?? null,
          updatedAt: new Date(),
        },
      });
  }
}

async function saveRecommendationsCache(
  listId: string,
  recommendations: RecommendationKey[],
  itemsUpdatedAt: Date,
): Promise<void> {
  await db
    .insert(listRecommendationsCache)
    .values({
      listId,
      recommendations,
      itemsUpdatedAt,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: listRecommendationsCache.listId,
      set: {
        recommendations,
        itemsUpdatedAt,
        updatedAt: new Date(),
      },
    });
}

async function fetchCacheRowsByIds(
  toFetch: { tmdbId: number; contentType: ContentTypeEnum }[],
): Promise<TMDBCache[]> {
  const movieIds = toFetch
    .filter((c) => c.contentType === ContentType.MOVIE)
    .map((c) => c.tmdbId);
  const tvIds = toFetch
    .filter((c) => c.contentType === ContentType.TV)
    .map((c) => c.tmdbId);

  const conditions = [];
  if (movieIds.length) {
    conditions.push(
      and(
        eq(tmdbCache.contentType, ContentType.MOVIE),
        inArray(tmdbCache.tmdbId, movieIds),
      ),
    );
  }
  if (tvIds.length) {
    conditions.push(
      and(
        eq(tmdbCache.contentType, ContentType.TV),
        inArray(tmdbCache.tmdbId, tvIds),
      ),
    );
  }

  if (!conditions.length) return [];

  return db
    .select()
    .from(tmdbCache)
    .where(or(...conditions));
}

function scoreCandidate(
  candidate: CacheEquivalent,
  tallies: {
    cast: Map<number, number>;
    genres: Map<number, number>;
    keywords: Map<number, number>;
  },
): number {
  let score = 0;

  /* Suggested improvements:
  - Rebalance core factors below based on number of typical matches
  - Scale "bonus score" elements based on the average base score so they don't get washed out
  */

  // highest sampled genre count: 9 (3.39 avg)

  for (const genreId of candidate.genreIds ?? []) {
    const count = tallies.genres.get(genreId);
    if (count) score += 3 * count;
  }

  // highest sampled keyword count: 35 (14.09 avg)

  for (const keywordId of candidate.keywordIds ?? []) {
    const count = tallies.keywords.get(keywordId);
    if (count) score += 2 * count;
  }

  // highest sampled cast count: 50 (max - 37.35 avg)

  for (const castId of candidate.castIds ?? []) {
    const count = tallies.cast.get(castId);
    if (count) score += 0.5 * count;
  }

  const voteAverage = Number(candidate.voteAverage);
  const voteCount = candidate.voteCount ?? 0;
  const voteWeight = Math.min(1, Math.max(0, voteCount / 100));
  score += voteAverage * voteWeight;

  const popularity = Number(candidate.popularity);
  score += Math.min(5, popularity * 0.01);

  const cutoff = getYearCutoffDate(5);
  if (candidate.releaseDate >= cutoff) score += 5;

  return score;
}

/** Members only, so a visitor to a public list cannot set off the TMDB work. */
export async function getListRecommendations(userId: string, listId: string) {
  const list = await getList(userId, listId);
  if (list === "notFound" || !isMemberList(list)) {
    return "notFound" as const;
  }

  const [itemAgg] = await db
    .select({
      latestCreatedAt: sql<string | null>`max(${listItems.createdAt})`.as(
        "latest_created_at",
      ),
    })
    .from(listItems)
    .where(eq(listItems.listId, listId));
  const latestItemCreatedAt = itemAgg?.latestCreatedAt
    ? new Date(itemAgg.latestCreatedAt)
    : new Date(0);

  const [cachedRecommendations] = await db
    .select()
    .from(listRecommendationsCache)
    .where(eq(listRecommendationsCache.listId, listId))
    .limit(1);

  const cacheCutoff = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);

  // Cache is fresh if it was updated within the last 14 days
  // and the list has not had items change since then
  const cacheStillFresh =
    cachedRecommendations?.updatedAt &&
    cachedRecommendations.updatedAt >= cacheCutoff &&
    cachedRecommendations.itemsUpdatedAt >= latestItemCreatedAt;

  if (cachedRecommendations && cacheStillFresh) {
    return getAllCachedContent(cachedRecommendations.recommendations, userId);
  }

  const rawListItems = await db
    .select({
      tmdbId: listItems.tmdbId,
      contentType: listItems.contentType,
    })
    .from(listItems)
    .where(eq(listItems.listId, listId));

  if (rawListItems.length === 0) return [];

  const listKeys = new Set(
    rawListItems.map((i) => `${i.contentType}:${i.tmdbId}`),
  );

  const listToFetch = rawListItems.map((i) => ({
    tmdbId: i.tmdbId,
    contentType: i.contentType as ContentTypeEnum,
  }));

  const listRowsWithExtras = await fetchCacheRowsByIds(listToFetch);

  const movieTallies = {
    cast: new Map<number, number>(),
    genres: new Map<number, number>(),
    keywords: new Map<number, number>(),
  };
  const tvTallies = {
    cast: new Map<number, number>(),
    genres: new Map<number, number>(),
    keywords: new Map<number, number>(),
  };

  const inc = (m: Map<number, number>, id: number) =>
    m.set(id, (m.get(id) ?? 0) + 1);

  for (const row of listRowsWithExtras) {
    const contentType = row.contentType as ContentTypeEnum;
    const tallies =
      contentType === ContentType.MOVIE ? movieTallies : tvTallies;

    for (const genreId of row.genreIds ?? []) inc(tallies.genres, genreId);
    for (const keywordId of row.keywordIds ?? [])
      inc(tallies.keywords, keywordId);
    for (const castId of row.castIds ?? []) inc(tallies.cast, castId);
  }

  const allowMovies =
    list.listType === ListType.MOVIE || list.listType === ListType.MIXED;
  const allowTV =
    list.listType === ListType.TV || list.listType === ListType.MIXED;

  const movieTop = {
    cast: pickTopIdsByCount(movieTallies.cast),
    genres: pickTopIdsByCount(movieTallies.genres),
    keywords: pickTopIdsByCount(movieTallies.keywords),
  };
  const tvTop = {
    genres: pickTopIdsByCount(tvTallies.genres),
    keywords: pickTopIdsByCount(tvTallies.keywords),
  };

  const discoverPromises: Promise<
    { tmdbId: number; contentType: ContentTypeEnum }[]
  >[] = [];

  if (allowMovies) {
    if (movieTop.cast.length) {
      Array.from({ length: 4 }).forEach((_, i) => {
        discoverPromises.push(
          tmdbClient
            .discoverMovies({
              page: i + 1,
              sortBy: "popularity.desc",
              withCast: movieTop.cast,
            })
            .then((r) =>
              r.results.map((m) => ({
                tmdbId: m.id,
                contentType: ContentType.MOVIE,
              })),
            ),
        );
      });
    }

    if (movieTop.keywords.length) {
      Array.from({ length: 4 }).forEach((_, i) => {
        discoverPromises.push(
          tmdbClient
            .discoverMovies({
              page: i + 1,
              sortBy: "popularity.desc",
              withKeywords: movieTop.keywords,
            })
            .then((r) =>
              r.results.map((m) => ({
                tmdbId: m.id,
                contentType: ContentType.MOVIE,
              })),
            ),
        );
      });
    }

    if (movieTop.genres.length) {
      Array.from({ length: 4 }).forEach((_, i) => {
        discoverPromises.push(
          tmdbClient
            .discoverMovies({
              page: i + 1,
              sortBy: "popularity.desc",
              withGenres: movieTop.genres,
            })
            .then((r) =>
              r.results.map((m) => ({
                tmdbId: m.id,
                contentType: ContentType.MOVIE,
              })),
            ),
        );
      });
    }
  }

  if (allowTV) {
    if (tvTop.keywords.length) {
      Array.from({ length: 4 }).forEach((_, i) => {
        discoverPromises.push(
          tmdbClient
            .discoverTVShows({
              page: i + 1,
              sortBy: "popularity.desc",
              withKeywords: tvTop.keywords,
            })
            .then((r) =>
              r.results.map((t) => ({
                tmdbId: t.id,
                contentType: ContentType.TV,
              })),
            ),
        );
      });
    }

    if (tvTop.genres.length) {
      Array.from({ length: 4 }).forEach((_, i) => {
        discoverPromises.push(
          tmdbClient
            .discoverTVShows({
              page: i + 1,
              sortBy: "popularity.desc",
              withGenres: tvTop.genres,
            })
            .then((r) =>
              r.results.map((t) => ({
                tmdbId: t.id,
                contentType: ContentType.TV,
              })),
            ),
        );
      });
    }
  }

  if (!discoverPromises.length) {
    await saveRecommendationsCache(listId, [], latestItemCreatedAt);
    return [];
  }

  const discovered = (await Promise.all(discoverPromises)).flat();
  const discoveredUnique = new Map<
    string,
    { tmdbId: number; contentType: ContentTypeEnum }
  >();
  for (const d of discovered) {
    const key = `${d.contentType}:${d.tmdbId}`;
    if (!discoveredUnique.has(key)) discoveredUnique.set(key, d);
  }

  const candidates = Array.from(discoveredUnique.values()).filter(
    (c) => !listKeys.has(`${c.contentType}:${c.tmdbId}`),
  );

  if (!candidates.length) {
    await saveRecommendationsCache(listId, [], latestItemCreatedAt);
    return [];
  }

  const movieIds = candidates
    .filter((c) => c.contentType === ContentType.MOVIE)
    .map((c) => c.tmdbId);
  const tvIds = candidates
    .filter((c) => c.contentType === ContentType.TV)
    .map((c) => c.tmdbId);

  const [movieDetails, tvDetails] = await Promise.all([
    mapWithConcurrency(movieIds, 3, (id) =>
      tmdbClient.getExtendedMovieDetails(id),
    ),
    mapWithConcurrency(tvIds, 3, (id) =>
      tmdbClient.getExtendedTVShowDetails(id),
    ),
  ]);

  const candidateDetails: CacheEquivalent[] = [];
  movieDetails.forEach((m) => {
    candidateDetails.push({
      tmdbId: m.id,
      contentType: ContentType.MOVIE,
      title: m.title,
      overview: m.overview,
      posterPath: m.poster_path,
      backdropPath: m.backdrop_path,
      genreIds: m.genres?.map((g) => g.id) ?? [],
      castIds: m.credits?.cast?.slice(0, 50).map((c) => c.id) ?? [],
      keywordIds: m.keywords?.keywords?.map((k) => k.id) ?? [],
      releaseDate: m.release_date ? new Date(m.release_date) : new Date(0),
      voteAverage: m.vote_average.toString(),
      voteCount: m.vote_count,
      popularity: m.popularity.toString(),
      adult: m.adult,
    });
  });

  tvDetails.forEach((t) => {
    candidateDetails.push({
      tmdbId: t.id,
      contentType: ContentType.TV,
      title: t.name,
      overview: t.overview,
      posterPath: t.poster_path,
      backdropPath: t.backdrop_path,
      genreIds: t.genres?.map((g) => g.id) ?? [],
      castIds: t.aggregate_credits?.cast?.slice(0, 50).map((c) => c.id) ?? [],
      keywordIds: t.keywords?.results?.map((k) => k.id) ?? [],
      releaseDate: t.first_air_date ? new Date(t.first_air_date) : new Date(0),
      voteAverage: t.vote_average.toString(),
      voteCount: t.vote_count,
      popularity: t.popularity.toString(),
      adult: false,
    });
  });

  const scored = candidateDetails
    .map((c) => {
      const tallies =
        c.contentType === ContentType.MOVIE ? movieTallies : tvTallies;
      return {
        content: c,
        score: scoreCandidate(c, tallies),
      };
    })
    .sort((a, b) => b.score - a.score);

  const take = Math.min(12, Math.max(6, scored.length));
  const topCandidates = scored.slice(0, take).map((s) => s.content);
  const recommendations: RecommendationKey[] = topCandidates.map((c) => ({
    tmdbId: c.tmdbId,
    contentType: c.contentType as ContentTypeEnum,
  }));

  await upsertTMDBCacheRows(topCandidates);
  await saveRecommendationsCache(listId, recommendations, latestItemCreatedAt);

  return getAllCachedContent(recommendations, userId);
}
