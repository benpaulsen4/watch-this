const TMDB_BASE_URL = "https://api.themoviedb.org/3";
const TMDB_IMAGE_BASE_URL = "https://image.tmdb.org/t/p";
const TMDB_API_KEY = process.env.TMDB_API_KEY;

// NOTE: TMDB API types are truncated to only the parts we use. For full types, see their API docs:
// https://developers.themoviedb.org/3/getting-started/introduction

export interface TMDBMovie {
  id: number;
  title: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date: string;
  vote_average: number;
  vote_count: number;
  genre_ids: number[];
  adult: boolean;
  popularity: number;
}

export interface TMDBTVShow {
  id: number;
  name: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  first_air_date: string;
  vote_average: number;
  vote_count: number;
  genre_ids: number[];
  popularity: number;
}

// Search result types with media_type for multi-search
export interface TMDBMovieSearchResult extends TMDBMovie {
  media_type: "movie";
}

export interface TMDBTVShowSearchResult extends TMDBTVShow {
  media_type: "tv";
}

export type TMDBSearchItem = TMDBMovieSearchResult | TMDBTVShowSearchResult;

export interface TMDBSearchResult {
  page: number;
  results: (TMDBMovie | TMDBTVShow)[];
  total_pages: number;
  total_results: number;
}

export interface TMDBMultiSearchResult {
  page: number;
  results: TMDBSearchItem[];
  total_pages: number;
  total_results: number;
}

export interface TMDBGenre {
  id: number;
  name: string;
}

export interface TMDBMovieDetails extends Omit<TMDBMovie, "genre_ids"> {
  genres: TMDBGenre[];
  // TMDB returns null for films it has no runtime for, and 0 for others. The
  // Series Finale runtime cache depends on telling "unknown" apart from
  // "zero", so this must not be narrowed back to `number` -- and anything
  // stored from it goes through `normaliseFilmRuntime` first.
  runtime: number | null;
}

/**
 * Normalise a film runtime for storage.
 *
 * TMDB reports "no runtime" as `0` about as often as it reports it as `null`,
 * and a stored `0` is indistinguishable from a film that genuinely lasts no
 * time: it gets summed as a *known* zero minutes instead of being counted as
 * unknown, silently understating "hours watched". Anything non-positive
 * becomes null, which is the cache's word for "asked, and TMDB does not know".
 */
export function normaliseFilmRuntime(
  runtime: number | null | undefined,
): number | null {
  return typeof runtime === "number" && runtime > 0 ? runtime : null;
}

export interface ExtendedTMDBMovieDetails extends TMDBMovieDetails {
  credits: TMDBMovieCredits;
  keywords: { keywords: TMDBKeyword[] };
}

export interface TMDBTVShowDetails extends Omit<TMDBTVShow, "genre_ids"> {
  genres: TMDBGenre[];
  last_episode_to_air: {
    air_date: string;
    episode_number: number;
    id: number;
    name: string;
    overview: string;
    production_code: string;
    season_number: number;
    still_path: string | null;
    vote_average: number;
    vote_count: number;
  } | null;
  next_episode_to_air: {
    air_date: string;
    episode_number: number;
    id: number;
    name: string;
    overview: string;
    production_code: string;
    season_number: number;
    still_path: string | null;
    vote_average: number;
    vote_count: number;
  } | null;
  number_of_episodes: number;
  number_of_seasons: number;
  seasons: TMDBSeasonSummary[];
  status: string;
}

export interface TMDBSeasonSummary {
  season_number: number;
  air_date: string | null;
  episode_count: number;
}

export interface TMDBReleaseDate {
  /** 1 premiere, 2 limited, 3 theatrical, 4 digital, 5 physical, 6 TV. */
  type: number;
  release_date: string;
}

export interface TMDBMovieReleaseDetails extends TMDBMovieDetails {
  status: string;
  release_dates: {
    results: { iso_3166_1: string; release_dates: TMDBReleaseDate[] }[];
  };
}

export interface ExtendedTMDBTVShowDetails extends TMDBTVShowDetails {
  aggregate_credits: TMDBTVAggregateCredits;
  keywords: { results: TMDBKeyword[] };
}

export interface TMDBEpisode {
  air_date: string | null;
  episode_number: number;
  name: string;
  overview: string;
  // TMDB returns null for episodes it has no runtime for. The Series Finale
  // runtime cache depends on telling "unknown" apart from "zero", so this
  // must not be narrowed back to `number`.
  runtime: number | null;
  /** "standard", "finale" or "mid_season". */
  episode_type?: string;
}

export interface TMDBWatchProvider {
  provider_id: number;
  provider_name: string;
  logo_path: string | null;
  display_priority: number;
}

export interface TMDBContentWatchProviders {
  results: {
    [region: string]: {
      link?: string;
      flatrate?: TMDBWatchProvider[];
      ads?: TMDBWatchProvider[];
      rent?: TMDBWatchProvider[];
      buy?: TMDBWatchProvider[];
    };
  };
}

export interface UserStreamingProvider {
  id: number;
  name: string;
  logoPath: string | null;
  region: string;
}

export interface TMDBMovieCastMember {
  character: string;
  id: number;
  name: string;
  profile_path: string | null;
}

export interface TMDBMovieCredits {
  cast: TMDBMovieCastMember[];
}

export interface TMDBTVAggregateRole {
  character: string;
}

export interface TMDBTVAggregateCastMember {
  id: number;
  name: string;
  profile_path: string | null;
  roles: TMDBTVAggregateRole[];
}

export interface TMDBTVAggregateCredits {
  cast: TMDBTVAggregateCastMember[];
}

export interface TMDBKeyword {
  id: number;
  name: string;
}

export interface TMDBSeason {
  episodes: TMDBEpisode[];
  name: string;
  season_number: number;
}

export type ContentType = "movie" | "tv";

/**
 * An error from a TMDB response that came back non-2xx, carrying the status.
 *
 * The status used to survive only as text inside the message, which made a
 * permanent 404 and a transient 429 or 5xx indistinguishable to any caller
 * unwilling to parse an error message. Callers that cache the *absence* of
 * data have to tell those apart, so the status is a real property.
 */
export interface TMDBHttpError extends Error {
  status: number;
}

export function isTMDBHttpError(error: unknown): error is TMDBHttpError {
  return (
    error instanceof Error &&
    typeof (error as Partial<TMDBHttpError>).status === "number"
  );
}

export interface RequestOptions {
  /** Skip the hour-long response cache. */
  fresh?: boolean;
  /** Abort a request that takes longer. Fresh requests always have a limit. */
  timeoutMs?: number;
}

class TMDBClient {
  private async request<T>(
    endpoint: string,
    params: Record<string, string> = {},
    postProcessor?: (data: T) => T,
    {
      fresh = false,
      // A hung request must not hold up the daily release job.
      timeoutMs = fresh ? 15_000 : undefined,
    }: RequestOptions = {},
  ): Promise<T> {
    if (!TMDB_API_KEY) {
      throw new Error("TMDB_API_KEY environment variable is required");
    }

    const url = new URL(`${TMDB_BASE_URL}${endpoint}`);
    url.searchParams.set("api_key", TMDB_API_KEY!);

    Object.entries(params).forEach(([key, value]) => {
      url.searchParams.set(key, value);
    });

    const preStart = new Date();

    const response = await fetch(url.toString(), {
      headers: {
        Accept: "application/json",
      },
      // Cached for an hour unless the caller needs today's answer.
      ...(fresh
        ? { cache: "no-store" }
        : { next: { revalidate: 3600 } }),
      ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
    });

    console.info(
      `[TMDB API] Request to ${endpoint} completed in ${
        new Date().getTime() - preStart.getTime()
      }ms`,
    );

    if (!response.ok) {
      // Same Error and same message as before -- the status is added, not
      // moved, so nothing that already catches this changes behaviour.
      const error = new Error(
        `TMDB API error: ${response.status} ${response.statusText}`,
      ) as TMDBHttpError;
      error.status = response.status;
      throw error;
    }

    const data = await response.json();
    if (postProcessor) {
      return postProcessor(data);
    }
    return data;
  }

  // Watch provider regions
  async getWatchProviderRegions(): Promise<{
    results: {
      iso_3166_1: string;
      english_name: string;
      native_name: string;
    }[];
  }> {
    return this.request("/watch/providers/regions", {
      language: "en-US",
    });
  }

  // Watch providers for a region (movie/tv)
  async getWatchProviders(
    type: ContentType,
    region: string,
  ): Promise<{ results: TMDBWatchProvider[] }> {
    const endpoint =
      type === "movie" ? "/watch/providers/movie" : "/watch/providers/tv";
    return this.request(endpoint, {
      watch_region: region,
      language: "en-US",
    });
  }

  // Search for movies and TV shows
  async searchMulti(
    query: string,
    page: number = 1,
  ): Promise<TMDBMultiSearchResult> {
    return this.request<TMDBMultiSearchResult>(
      "/search/multi",
      {
        query: encodeURIComponent(query),
        page: page.toString(),
      },
      (data) => ({
        ...data,
        results: data.results.filter(
          (item) => (item.media_type as string) !== "person",
        ),
      }),
    );
  }

  // Search for movies only
  async searchMovies(
    query: string,
    page: number = 1,
    year?: number,
  ): Promise<TMDBSearchResult> {
    const queryParams: Record<string, string> = {
      query: encodeURIComponent(query),
      page: page.toString(),
    };
    if (year) queryParams.year = year.toString();
    return this.request<TMDBSearchResult>("/search/movie", queryParams);
  }

  // Search for TV shows only
  async searchTVShows(
    query: string,
    page: number = 1,
    year?: number,
  ): Promise<TMDBSearchResult> {
    const queryParams: Record<string, string> = {
      query: encodeURIComponent(query),
      page: page.toString(),
    };
    if (year) queryParams.year = year.toString();
    return this.request<TMDBSearchResult>("/search/tv", queryParams);
  }

  // Get movie details
  async getMovieDetails(movieId: number): Promise<TMDBMovieDetails> {
    return this.request<TMDBMovieDetails>(`/movie/${movieId}`);
  }

  // Get movie details with every country's release dates
  async getMovieReleaseDates(
    movieId: number,
    options?: RequestOptions,
  ): Promise<TMDBMovieReleaseDetails> {
    return this.request<TMDBMovieReleaseDetails>(
      `/movie/${Number(movieId)}`,
      { append_to_response: "release_dates" },
      undefined,
      options,
    );
  }

  // Get extended movie details for caching
  async getExtendedMovieDetails(
    movieId: number,
    options?: RequestOptions,
  ): Promise<ExtendedTMDBMovieDetails> {
    // Build the path from a numeric-only value and pass append_to_response as
    // a query param rather than concatenating into the path (API-06).
    return this.request<ExtendedTMDBMovieDetails>(
      `/movie/${Number(movieId)}`,
      { append_to_response: "credits,keywords" },
      undefined,
      options,
    );
  }

  // Get TV show details
  async getTVShowDetails(
    tvId: number,
    options?: RequestOptions,
  ): Promise<TMDBTVShowDetails> {
    return this.request<TMDBTVShowDetails>(
      `/tv/${tvId}`,
      {},
      undefined,
      options,
    );
  }

  // Get extended TV show details for caching
  async getExtendedTVShowDetails(
    tvId: number,
    options?: RequestOptions,
  ): Promise<ExtendedTMDBTVShowDetails> {
    // Build the path from a numeric-only value and pass append_to_response as
    // a query param rather than concatenating into the path (API-06).
    return this.request<ExtendedTMDBTVShowDetails>(
      `/tv/${Number(tvId)}`,
      { append_to_response: "aggregate_credits,keywords" },
      undefined,
      options,
    );
  }

  // Get trending content
  async getTrending(
    mediaType: "all" | "movie" | "tv" = "all",
    timeWindow: "day" | "week" = "week",
  ): Promise<TMDBMultiSearchResult> {
    return this.request<TMDBMultiSearchResult>(
      `/trending/${mediaType}/${timeWindow}`,
      {},
      (data) => ({
        ...data,
        results: data.results.filter(
          (item) => (item.media_type as string) !== "person",
        ),
      }),
    );
  }

  // Get popular movies
  async getPopularMovies(page: number = 1): Promise<TMDBSearchResult> {
    return this.request<TMDBSearchResult>("/movie/popular", {
      page: page.toString(),
    });
  }

  // Get popular TV shows
  async getPopularTVShows(page: number = 1): Promise<TMDBSearchResult> {
    return this.request<TMDBSearchResult>("/tv/popular", {
      page: page.toString(),
    });
  }

  // Get movie genres
  async getMovieGenres(): Promise<{ genres: TMDBGenre[] }> {
    return this.request<{ genres: TMDBGenre[] }>("/genre/movie/list");
  }

  // Get TV genres
  async getTVGenres(): Promise<{ genres: TMDBGenre[] }> {
    return this.request<{ genres: TMDBGenre[] }>("/genre/tv/list");
  }

  // Discover movies with filters
  async discoverMovies(
    params: {
      page?: number;
      genre?: number;
      year?: number;
      sortBy?: string;
      withCast?: number[];
      withGenres?: number[];
      withKeywords?: number[];
      /** Whether a title needs all of the ids in each list, or any one. */
      match?: "all" | "any";
    } = {},
    options?: RequestOptions,
  ): Promise<TMDBSearchResult> {
    const queryParams: Record<string, string> = {
      page: (params.page || 1).toString(),
      sort_by: params.sortBy || "popularity.desc",
    };
    // TMDB reads a comma as "and" and a pipe as "or".
    const separator = params.match === "any" ? "|" : ",";

    if (params.genre) {
      queryParams.with_genres = params.genre.toString();
    }

    if (params.withCast?.length) {
      queryParams.with_cast = params.withCast.join(separator);
    }

    if (params.withGenres?.length) {
      queryParams.with_genres = params.withGenres.join(separator);
    }

    if (params.withKeywords?.length) {
      queryParams.with_keywords = params.withKeywords.join(separator);
    }

    if (params.year) {
      queryParams.year = params.year.toString();
    }

    return this.request<TMDBSearchResult>(
      "/discover/movie",
      queryParams,
      undefined,
      options,
    );
  }

  // Discover TV shows with filters
  async discoverTVShows(
    params: {
      page?: number;
      genre?: number;
      year?: number;
      sortBy?: string;
      withGenres?: number[];
      withKeywords?: number[];
      /** Whether a title needs all of the ids in each list, or any one. */
      match?: "all" | "any";
    } = {},
    options?: RequestOptions,
  ): Promise<TMDBSearchResult> {
    const queryParams: Record<string, string> = {
      page: (params.page || 1).toString(),
      sort_by: params.sortBy || "popularity.desc",
    };
    // TMDB reads a comma as "and" and a pipe as "or".
    const separator = params.match === "any" ? "|" : ",";

    if (params.genre) {
      queryParams.with_genres = params.genre.toString();
    }

    if (params.withGenres?.length) {
      queryParams.with_genres = params.withGenres.join(separator);
    }

    if (params.withKeywords?.length) {
      queryParams.with_keywords = params.withKeywords.join(separator);
    }

    if (params.year) {
      queryParams.first_air_date_year = params.year.toString();
    }

    return this.request<TMDBSearchResult>(
      "/discover/tv",
      queryParams,
      undefined,
      options,
    );
  }

  // Get TV show season details with episodes
  async getTVSeasonDetails(
    tvId: number,
    seasonNumber: number,
    options?: RequestOptions,
  ): Promise<TMDBSeason> {
    return this.request<TMDBSeason>(
      `/tv/${tvId}/season/${seasonNumber}`,
      {},
      undefined,
      options,
    );
  }

  // Get specific episode details
  async getTVEpisodeDetails(
    tvId: number,
    seasonNumber: number,
    episodeNumber: number,
  ): Promise<TMDBEpisode> {
    return this.request<TMDBEpisode>(
      `/tv/${tvId}/season/${seasonNumber}/episode/${episodeNumber}`,
    );
  }
  // Get content-specific watch providers (per region)
  async getContentWatchProviders(
    type: "movie" | "tv",
    id: number,
  ): Promise<TMDBContentWatchProviders> {
    const path =
      type === "movie"
        ? `/movie/${id}/watch/providers`
        : `/tv/${id}/watch/providers`;
    return this.request<TMDBContentWatchProviders>(path);
  }

  async getMovieCredits(movieId: number): Promise<TMDBMovieCredits> {
    return this.request<TMDBMovieCredits>(`/movie/${movieId}/credits`);
  }

  async getTVAggregateCredits(tvId: number): Promise<TMDBTVAggregateCredits> {
    return this.request<TMDBTVAggregateCredits>(
      `/tv/${tvId}/aggregate_credits`,
    );
  }
}

// Utility functions for image URLs
export function getImageUrl(
  path: string | null,
  size:
    | "w92"
    | "w154"
    | "w185"
    | "w342"
    | "w500"
    | "w780"
    | "original" = "w500",
): string | null {
  if (!path) return null;
  return `${TMDB_IMAGE_BASE_URL}/${size}${path}`;
}

// Create and export the TMDB client instance
export const tmdbClient = new TMDBClient();
