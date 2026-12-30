import { and, eq, notInArray, sql } from "drizzle-orm";

import {
  ContentType,
  type ContentTypeEnum,
  db,
  episodeReleases,
  type NewTitleRelease,
  titleReleases,
} from "@/lib/db";
import { ensureCached } from "@/lib/tmdb/cache-utils";
import { isTMDBHttpError, tmdbClient } from "@/lib/tmdb/client";

import {
  announcedSeason,
  calendarStart,
  type EpisodeDay,
  seasonsToFetch,
  toCountryDates,
  toDay,
  toEpisodeDays,
} from "./tmdb";

export interface TitleKey {
  tmdbId: number;
  contentType: ContentTypeEnum;
}

type TitleDates = Omit<NewTitleRelease, "tmdbId" | "contentType" | "fetchedAt">;

/** Null when TMDB has no such title or season. Other failures throw. */
async function orNotFound<T>(request: Promise<T>): Promise<T | null> {
  try {
    return await request;
  } catch (error) {
    if (isTMDBHttpError(error) && error.status === 404) return null;
    throw error;
  }
}

async function saveTitle(
  { tmdbId, contentType }: TitleKey,
  dates: TitleDates,
  seasons: number[] = [],
  episodes: EpisodeDay[] = [],
  /** Shows only: every other season's episodes are deleted. */
  liveSeasons: number[] = [],
): Promise<void> {
  const now = new Date();
  const row = {
    tmdbStatus: null,
    primaryDate: null,
    countryDates: null,
    announcedSeason: null,
    ...dates,
    fetchedAt: now,
  };

  await db.transaction(async (tx) => {
    await tx
      .insert(titleReleases)
      .values({ tmdbId, contentType, ...row })
      .onConflictDoUpdate({
        target: [titleReleases.tmdbId, titleReleases.contentType],
        set: row,
      });

    if (episodes.length > 0) {
      await tx
        .insert(episodeReleases)
        .values(episodes.map((e) => ({ tmdbId, ...e, updatedAt: now })))
        .onConflictDoUpdate({
          target: [
            episodeReleases.tmdbId,
            episodeReleases.seasonNumber,
            episodeReleases.episodeNumber,
          ],
          set: {
            name: sql`excluded.name`,
            airDate: sql`excluded.air_date`,
            isFinale: sql`excluded.is_finale`,
            updatedAt: now,
          },
        });
    }

    if (contentType === ContentType.TV) {
      await tx
        .delete(episodeReleases)
        .where(
          and(
            eq(episodeReleases.tmdbId, tmdbId),
            liveSeasons.length > 0
              ? notInArray(episodeReleases.seasonNumber, liveSeasons)
              : undefined,
          ),
        );
    }

    // Episodes TMDB has since removed.
    for (const seasonNumber of seasons) {
      const kept = episodes
        .filter((e) => e.seasonNumber === seasonNumber)
        .map((e) => e.episodeNumber);
      await tx
        .delete(episodeReleases)
        .where(
          and(
            eq(episodeReleases.tmdbId, tmdbId),
            eq(episodeReleases.seasonNumber, seasonNumber),
            kept.length > 0
              ? notInArray(episodeReleases.episodeNumber, kept)
              : undefined,
          ),
        );
    }
  });
}

async function refreshShow(title: TitleKey): Promise<void> {
  const show = await orNotFound(
    tmdbClient.getTVShowDetails(title.tmdbId, { fresh: true }),
  );
  if (!show) return saveTitle(title, {});

  const from = calendarStart(new Date().toISOString().slice(0, 10));
  const seasons = seasonsToFetch(show, from);
  const episodes: EpisodeDay[] = [];
  for (const seasonNumber of seasons) {
    const season = await orNotFound(
      tmdbClient.getTVSeasonDetails(title.tmdbId, seasonNumber, {
        fresh: true,
      }),
    );
    episodes.push(...toEpisodeDays(seasonNumber, season?.episodes ?? []));
  }

  // A season's episode count can lag behind its episode list.
  const liveSeasons = [
    ...show.seasons
      .filter((season) => season.episode_count > 0)
      .map((season) => season.season_number),
    ...episodes.map((e) => e.seasonNumber),
  ];

  await ensureCached(title.tmdbId, title.contentType);
  await saveTitle(
    title,
    {
      tmdbStatus: show.status,
      announcedSeason: announcedSeason(show, episodes),
    },
    seasons,
    episodes,
    liveSeasons,
  );
}

async function refreshMovie(title: TitleKey): Promise<void> {
  const movie = await orNotFound(
    tmdbClient.getMovieReleaseDates(title.tmdbId, { fresh: true }),
  );
  if (!movie) return saveTitle(title, {});

  await ensureCached(title.tmdbId, title.contentType);
  await saveTitle(title, {
    tmdbStatus: movie.status,
    primaryDate: toDay(movie.release_date),
    countryDates: toCountryDates(movie.release_dates.results),
  });
}

/** Fetches and stores one title's dates. Throws, changing nothing, if TMDB fails. */
export function refreshTitle(title: TitleKey): Promise<void> {
  return title.contentType === ContentType.TV
    ? refreshShow(title)
    : refreshMovie(title);
}

const CONCURRENCY = 4;

export interface RefreshSummary {
  refreshed: number;
  failed: number;
  /** Not started before `deadline`. */
  leftOver: number;
}

/** Refreshes titles in order, a few at a time. One failure never stops the rest. */
export async function refreshTitles(
  titles: TitleKey[],
  { deadline = Infinity }: { deadline?: number } = {},
): Promise<RefreshSummary> {
  const queue = [...titles];
  const summary: RefreshSummary = { refreshed: 0, failed: 0, leftOver: 0 };

  const worker = async () => {
    while (Date.now() < deadline) {
      const title = queue.shift();
      if (!title) return;
      try {
        await refreshTitle(title);
        summary.refreshed += 1;
      } catch (error) {
        summary.failed += 1;
        console.error(
          `Release dates: ${title.contentType} ${title.tmdbId} failed`,
          error,
        );
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  summary.leftOver = queue.length;
  return summary;
}
