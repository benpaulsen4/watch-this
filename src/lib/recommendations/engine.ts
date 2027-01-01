import { sql } from "drizzle-orm";

import {
  ContentType,
  type ContentTypeEnum,
  db,
  type TMDBCache,
  tmdbCache,
} from "@/lib/db";
import {
  type ExtendedTMDBMovieDetails,
  type ExtendedTMDBTVShowDetails,
  type RequestOptions,
  tmdbClient,
} from "@/lib/tmdb/client";
import { normaliseFilmRuntime } from "@/lib/tmdb/film-runtime";

export interface TitleKey {
  tmdbId: number;
  contentType: ContentTypeEnum;
}

export const titleKey = (title: { tmdbId: number; contentType: string }) =>
  `${title.contentType}:${title.tmdbId}`;

/** What two titles are compared on. */
export type TitleTraits = Pick<
  TMDBCache,
  "tmdbId" | "contentType" | "genreIds" | "castIds" | "keywordIds"
>;

// `runtime` is left off for shows, whose episodes vary in length.
export type FetchedTitle = Omit<
  TMDBCache,
  "id" | "createdAt" | "updatedAt" | "runtime"
> & { runtime?: number | null };

export interface RecommendOptions {
  types: readonly ContentTypeEnum[];
  /** `titleKey`s never to suggest. */
  exclude: ReadonlySet<string>;
  /** Whether a candidate must have all three top cast, genres or keywords, or any. */
  match: "all" | "any";
  /** Pages read for each search. */
  pages: number;
  /**
   * Leave out a candidate whose details cannot be fetched, instead of failing.
   * Still fails if more than half of the requests do, or none of the
   * candidates is fetched.
   */
  skipFailures?: boolean;
  /** Epoch ms after which no more details are requested. */
  deadline?: number;
  request?: RequestOptions;
}

interface Tallies {
  cast: Map<number, number>;
  genres: Map<number, number>;
  keywords: Map<number, number>;
}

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

export async function mapWithConcurrency<T, R>(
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

function scoreCandidate(
  candidate: FetchedTitle,
  tallies: Tallies,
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

function tally(titles: TitleTraits[]): Tallies {
  const tallies: Tallies = {
    cast: new Map(),
    genres: new Map(),
    keywords: new Map(),
  };
  const add = (counts: Map<number, number>, ids: number[] | null) => {
    for (const id of ids ?? []) counts.set(id, (counts.get(id) ?? 0) + 1);
  };
  for (const title of titles) {
    add(tallies.cast, title.castIds);
    add(tallies.genres, title.genreIds);
    add(tallies.keywords, title.keywordIds);
  }
  return tallies;
}

const toDate = (day: string | null | undefined) =>
  day ? new Date(day) : new Date(0);

const fromMovie = (movie: ExtendedTMDBMovieDetails): FetchedTitle => ({
  tmdbId: movie.id,
  contentType: ContentType.MOVIE,
  title: movie.title,
  overview: movie.overview,
  posterPath: movie.poster_path,
  backdropPath: movie.backdrop_path,
  genreIds: movie.genres?.map((g) => g.id) ?? [],
  castIds: movie.credits?.cast?.slice(0, 50).map((c) => c.id) ?? [],
  keywordIds: movie.keywords?.keywords?.map((k) => k.id) ?? [],
  releaseDate: toDate(movie.release_date),
  voteAverage: movie.vote_average.toString(),
  voteCount: movie.vote_count,
  popularity: movie.popularity.toString(),
  adult: movie.adult,
  runtime: normaliseFilmRuntime(movie.runtime),
});

const fromShow = (show: ExtendedTMDBTVShowDetails): FetchedTitle => ({
  tmdbId: show.id,
  contentType: ContentType.TV,
  title: show.name,
  overview: show.overview,
  posterPath: show.poster_path,
  backdropPath: show.backdrop_path,
  genreIds: show.genres?.map((g) => g.id) ?? [],
  castIds: show.aggregate_credits?.cast?.slice(0, 50).map((c) => c.id) ?? [],
  keywordIds: show.keywords?.results?.map((k) => k.id) ?? [],
  releaseDate: toDate(show.first_air_date),
  voteAverage: show.vote_average.toString(),
  voteCount: show.vote_count,
  popularity: show.popularity.toString(),
  adult: false,
});

async function findCandidates(
  type: ContentTypeEnum,
  tallies: Tallies,
  { match, pages, request }: RecommendOptions,
): Promise<number[]> {
  const cast = pickTopIdsByCount(tallies.cast);
  const genres = pickTopIdsByCount(tallies.genres);
  const keywords = pickTopIdsByCount(tallies.keywords);

  // TMDB cannot search shows by cast.
  const searches = [
    ...(type === ContentType.MOVIE && cast.length ? [{ withCast: cast }] : []),
    ...(keywords.length ? [{ withKeywords: keywords }] : []),
    ...(genres.length ? [{ withGenres: genres }] : []),
  ];

  // Left off entirely when there are none, rather than passed as undefined.
  const extra: [RequestOptions?] = request ? [request] : [];
  const found = await Promise.all(
    searches.flatMap((search) =>
      Array.from({ length: pages }, async (_, i) => {
        const params = {
          page: i + 1,
          sortBy: "popularity.desc",
          match,
          ...search,
        };
        const { results } =
          type === ContentType.MOVIE
            ? await tmdbClient.discoverMovies(params, ...extra)
            : await tmdbClient.discoverTVShows(params, ...extra);
        return results.map((result) => result.id);
      }),
    ),
  );
  return [...new Set(found.flat())];
}

async function fetchDetails(
  type: ContentTypeEnum,
  tmdbId: number,
  request?: RequestOptions,
): Promise<FetchedTitle> {
  const extra: [RequestOptions?] = request ? [request] : [];
  return type === ContentType.MOVIE
    ? fromMovie(await tmdbClient.getExtendedMovieDetails(tmdbId, ...extra))
    : fromShow(await tmdbClient.getExtendedTVShowDetails(tmdbId, ...extra));
}

/**
 * Finds titles like `sources` on TMDB, best first. Shows and films are tallied
 * apart but ranked together.
 */
export async function recommend(
  sources: TitleTraits[],
  options: RecommendOptions,
): Promise<FetchedTitle[]> {
  const perType = await Promise.all(
    options.types.map(async (type) => {
      const tallies = tally(sources.filter((s) => s.contentType === type));
      const candidates = (await findCandidates(type, tallies, options)).filter(
        (tmdbId) =>
          !options.exclude.has(titleKey({ tmdbId, contentType: type })),
      );
      return { type, tallies, candidates };
    }),
  );

  const { request, skipFailures, deadline = Infinity } = options;
  let made = 0;
  let failed = 0;
  const scored = await Promise.all(
    perType.map(async ({ type, tallies, candidates }) => {
      const details = await mapWithConcurrency(candidates, 3, async (tmdbId) => {
        if (Date.now() > deadline) return null;
        made += 1;
        try {
          return await fetchDetails(type, tmdbId, request);
        } catch (error) {
          if (!skipFailures) throw error;
          failed += 1;
          return null;
        }
      });
      return details.flatMap((title) =>
        title ? [{ title, score: scoreCandidate(title, tallies) }] : [],
      );
    }),
  );

  const fetched = scored.flat();
  const wanted = perType.some(({ candidates }) => candidates.length > 0);
  if (skipFailures && (failed * 2 > made || (wanted && !fetched.length))) {
    throw new Error(
      made
        ? `TMDB: ${failed} of ${made} detail requests failed`
        : "TMDB: ran out of time before requesting any details",
    );
  }

  return fetched
    .sort((a, b) => b.score - a.score)
    .map(({ title }) => title);
}

/** Stores what `recommend` fetched, so the titles can be shown. */
export async function saveTitles(items: FetchedTitle[]): Promise<void> {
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
        runtime: item.runtime,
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
          // TMDB sometimes loses a runtime it had, so a stored one stays.
          runtime: sql`coalesce(${tmdbCache.runtime}, excluded.runtime)`,
          updatedAt: new Date(),
        },
      });
  }
}
