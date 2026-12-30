import { and, eq, gte, ne, sql } from "drizzle-orm";

import {
  ContentType,
  type CountryReleaseDates,
  db,
  episodeReleases,
  episodeWatchStatus,
  titleReleases,
  tmdbCache,
  type User,
  userContentStatus,
  WatchStatus,
  type WatchStatusEnum,
} from "@/lib/db";
import { listMissingTitles } from "@/lib/releases/followed";
import { refreshTitles } from "@/lib/releases/refresh";
import { calendarStart } from "@/lib/releases/tmdb";
import { getTimezoneDateKey } from "@/lib/time";
import { cacheColumns, mapToContent } from "@/lib/tmdb/cache-utils";

import { sortEntries, toEpisodeEntries, toMovieEntries } from "./entries";
import type { CalendarEntry, CalendarResponse, UndatedEntry } from "./types";

const FETCH_PER_REQUEST = 20;
/** Slow TMDB answers must not hold up the dates already stored. */
const FETCH_BUDGET_MS = 8000;
const OVER_STATUSES = ["Ended", "Canceled", "Released"];

/** Fetches a batch of never-fetched titles and says how many are left. */
async function fetchMissing(userId: string): Promise<number> {
  const missing = await listMissingTitles(userId);
  if (missing.length === 0) return 0;
  const { refreshed, leftOver } = await refreshTitles(
    missing.slice(0, FETCH_PER_REQUEST),
    { deadline: Date.now() + FETCH_BUDGET_MS },
  );
  // With no progress and nothing untried, asking again only repeats failures.
  return refreshed > 0 || leftOver > 0 ? missing.length - refreshed : 0;
}

function loadTitles(userId: string, country: string | null) {
  return db
    .select({
      cache: cacheColumns,
      status: userContentStatus.status,
      statusUpdatedAt: userContentStatus.updatedAt,
      tmdbStatus: titleReleases.tmdbStatus,
      primaryDate: titleReleases.primaryDate,
      announcedSeason: titleReleases.announcedSeason,
      countryDates: sql<CountryReleaseDates | null>`${titleReleases.countryDates} -> ${country ?? ""}::text`,
    })
    .from(userContentStatus)
    .innerJoin(
      titleReleases,
      and(
        eq(titleReleases.tmdbId, userContentStatus.tmdbId),
        eq(titleReleases.contentType, userContentStatus.contentType),
      ),
    )
    .innerJoin(
      tmdbCache,
      and(
        eq(tmdbCache.tmdbId, userContentStatus.tmdbId),
        eq(tmdbCache.contentType, userContentStatus.contentType),
      ),
    )
    .where(
      and(
        eq(userContentStatus.userId, userId),
        ne(userContentStatus.status, WatchStatus.DROPPED),
      ),
    );
}

function loadEpisodes(userId: string, from: string) {
  return db
    .select({
      tmdbId: episodeReleases.tmdbId,
      season: episodeReleases.seasonNumber,
      episode: episodeReleases.episodeNumber,
      name: episodeReleases.name,
      airDate: sql<string>`${episodeReleases.airDate}`,
      isFinale: episodeReleases.isFinale,
      watched: sql<boolean>`coalesce(${episodeWatchStatus.watched}, false)`,
      seasonSize: sql<number>`(
        select count(*)::int from episode_releases s
        where s.tmdb_id = ${episodeReleases.tmdbId}
          and s.season_number = ${episodeReleases.seasonNumber}
      )`,
    })
    .from(episodeReleases)
    .innerJoin(
      userContentStatus,
      and(
        eq(userContentStatus.userId, userId),
        eq(userContentStatus.tmdbId, episodeReleases.tmdbId),
        eq(userContentStatus.contentType, ContentType.TV),
        ne(userContentStatus.status, WatchStatus.DROPPED),
      ),
    )
    .leftJoin(
      episodeWatchStatus,
      and(
        eq(episodeWatchStatus.userId, userId),
        eq(episodeWatchStatus.tmdbId, episodeReleases.tmdbId),
        eq(episodeWatchStatus.seasonNumber, episodeReleases.seasonNumber),
        eq(episodeWatchStatus.episodeNumber, episodeReleases.episodeNumber),
      ),
    )
    .where(
      and(
        gte(episodeReleases.airDate, from),
        gte(episodeReleases.seasonNumber, 1),
      ),
    );
}

export async function getCalendar(
  user: Pick<User, "id" | "timezone" | "country">,
): Promise<CalendarResponse> {
  const pending = await fetchMissing(user.id);

  const today = getTimezoneDateKey(new Date(), user.timezone);
  const from = calendarStart(today);
  const [titleRows, episodeRows] = await Promise.all([
    loadTitles(user.id, user.country),
    loadEpisodes(user.id, from),
  ]);

  const completedOn = new Map<number, string>();
  const entries: CalendarEntry[] = [];
  const undated: UndatedEntry[] = [];

  for (const row of titleRows) {
    const { tmdbId, contentType } = row.cache;
    const completed = row.status === WatchStatus.COMPLETED;
    const over = OVER_STATUSES.includes(row.tmdbStatus ?? "");

    if (contentType === ContentType.MOVIE) {
      const dates = toMovieEntries({ tmdbId, ...row, watched: completed });
      entries.push(...dates.filter((entry) => entry.date >= from));
      // A null status means TMDB has no such film.
      if (dates.length === 0 && row.tmdbStatus !== null && !over)
        undated.push({ tmdbId, contentType: ContentType.MOVIE, season: null });
      continue;
    }

    if (completed)
      completedOn.set(
        tmdbId,
        getTimezoneDateKey(row.statusUpdatedAt, user.timezone),
      );
    if (row.announcedSeason !== null && !over)
      undated.push({
        tmdbId,
        contentType: ContentType.TV,
        season: row.announcedSeason,
      });
  }

  entries.push(
    ...toEpisodeEntries(
      episodeRows.map((row) => ({
        ...row,
        completedOn: completedOn.get(row.tmdbId) ?? null,
      })),
    ),
  );

  const key = (contentType: string, tmdbId: number) =>
    `${contentType}:${tmdbId}`;
  const entryKey = (entry: CalendarEntry) =>
    key(entry.kind === "movie" ? "movie" : "tv", entry.tmdbId);
  const titles = new Map(
    titleRows.map((row) => [
      key(row.cache.contentType, row.cache.tmdbId),
      {
        ...mapToContent(row.cache),
        watchStatus: row.status as WatchStatusEnum,
        statusUpdatedAt: row.statusUpdatedAt.toISOString(),
      },
    ]),
  );
  const titleOf = (id: string) => titles.get(id)?.title ?? "";

  // The two queries are separate statements, so a title can vanish in between.
  const known = entries.filter((entry) => titles.has(entryKey(entry)));
  const used = new Set([
    ...known.map(entryKey),
    ...undated.map((entry) => key(entry.contentType, entry.tmdbId)),
  ]);

  return {
    today,
    from,
    country: user.country,
    pending,
    titles: [...titles].flatMap(([id, title]) => (used.has(id) ? title : [])),
    entries: sortEntries(known, (entry) => titleOf(entryKey(entry))),
    undated: undated.sort((a, b) =>
      titleOf(key(a.contentType, a.tmdbId)).localeCompare(
        titleOf(key(b.contentType, b.tmdbId)),
      ),
    ),
  };
}
