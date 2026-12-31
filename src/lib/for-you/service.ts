import { and, eq, inArray, or, sql } from "drizzle-orm";

import {
  ContentType,
  type ContentTypeEnum,
  db,
  episodeWatchStatus,
  showSchedules,
  tmdbCache,
  type User,
  userContentStatus,
  userRecommendations,
  WatchStatus,
  type WatchStatusEnum,
} from "@/lib/db";
import {
  mapWithConcurrency,
  type TitleKey,
  titleKey,
} from "@/lib/recommendations/engine";
import { isDue } from "@/lib/recommendations/for-user";
import { getNextEpisodes } from "@/lib/releases/next-episode";
import { getTimezoneDateKey } from "@/lib/time";
import {
  cacheColumns,
  ensureCached,
  mapToContent,
} from "@/lib/tmdb/cache-utils";

import type { TMDBContent } from "../content-status/types";
import type { ForYouItem, ForYouResponse } from "./types";

/** Recommendations fill the grid up to this. Nothing else is limited. */
const GRID_SIZE = 12;
const NEW_SEASON_DAYS = 30;
const FETCH_CONCURRENCY = 4;
const FETCH_BUDGET_MS = 3000;
/** A recommendation can be said to be like a title with one of these. */
const LIKEABLE: ReadonlySet<string> = new Set([
  WatchStatus.WATCHING,
  WatchStatus.PAUSED,
  WatchStatus.COMPLETED,
]);

const showKey = (tmdbId: number) =>
  titleKey({ tmdbId, contentType: ContentType.TV });

/** Shows scheduled for this weekday that the user is still following. */
function loadTodaysShows(userId: string, today: string) {
  return db
    .select({
      tmdbId: showSchedules.tmdbId,
      // Which day this was is worked out here: Postgres rejects some zone names
      // that `Intl` accepts, and reads offsets such as "+10:00" backwards.
      lastWatchedAt: sql<Date | null>`(
        select max(w.watched_at) from ${episodeWatchStatus} w
        where w.user_id = ${userId}
          and w.tmdb_id = ${showSchedules.tmdbId}
          and w.watched
      )`.mapWith(episodeWatchStatus.watchedAt),
    })
    .from(showSchedules)
    .innerJoin(
      userContentStatus,
      and(
        eq(userContentStatus.userId, showSchedules.userId),
        eq(userContentStatus.tmdbId, showSchedules.tmdbId),
        eq(userContentStatus.contentType, ContentType.TV),
        inArray(userContentStatus.status, [
          WatchStatus.WATCHING,
          WatchStatus.PLANNING,
        ]),
      ),
    )
    .where(
      and(
        eq(showSchedules.userId, userId),
        // Both count from Sunday as 0.
        sql`${showSchedules.dayOfWeek} = extract(dow from ${today}::date)`,
      ),
    );
}

/**
 * The newest season of each show being watched that started in the last month
 * and has nothing ticked. Latest start first.
 */
function loadNewSeasons(userId: string, today: string) {
  return db.execute<{ tmdb_id: number; season: number }>(sql`
    select tmdb_id, season from (
      select distinct on (e.tmdb_id)
        e.tmdb_id, e.season_number as season, min(e.air_date) as starts
      from episode_releases e
      join user_content_status s
        on s.tmdb_id = e.tmdb_id
        and s.user_id = ${userId}
        and s.content_type = ${ContentType.TV}
        and s.status = ${WatchStatus.WATCHING}
      where e.season_number >= 2
        and not exists (
          select 1 from episode_watch_status w
          where w.user_id = ${userId}
            and w.tmdb_id = e.tmdb_id
            and w.season_number = e.season_number
            and w.watched
        )
      group by e.tmdb_id, e.season_number
      having min(e.air_date)
        between ${today}::date - ${NEW_SEASON_DAYS}::int and ${today}::date
      order by e.tmdb_id, e.season_number desc
    ) n
    order by starts desc, tmdb_id
  `);
}

async function readCache(titles: TitleKey[]) {
  const ids = (type: ContentTypeEnum) =>
    titles.filter((t) => t.contentType === type).map((t) => t.tmdbId);
  const ofType = (type: ContentTypeEnum) =>
    and(eq(tmdbCache.contentType, type), inArray(tmdbCache.tmdbId, ids(type)));

  const rows = await db
    .select(cacheColumns)
    .from(tmdbCache)
    .where(or(ofType(ContentType.MOVIE), ofType(ContentType.TV)));
  return new Map(rows.map((row) => [titleKey(row), mapToContent(row)]));
}

/**
 * Caches what it can of `titles` within `budgetMs`. Fetches already running
 * then are left to finish, and no more are started.
 */
async function cacheWithin(titles: TitleKey[], budgetMs: number) {
  let expired = false;
  let timer: NodeJS.Timeout | undefined;
  const fetching = mapWithConcurrency(titles, FETCH_CONCURRENCY, async (t) => {
    if (expired) return;
    try {
      await ensureCached(t.tmdbId, t.contentType);
    } catch {
      // The title is left out.
    }
  });
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      expired = true;
      resolve();
    }, budgetMs);
  });
  await Promise.race([fetching, timeout]);
  clearTimeout(timer);
}

/** Details as stored, fetching only what has never been. */
async function loadContent(
  titles: TitleKey[],
  budgetMs: number,
): Promise<Map<string, TMDBContent>> {
  const cached = await readCache(titles);
  const missing = titles.filter((title) => !cached.has(titleKey(title)));
  if (missing.length === 0) return cached;

  await cacheWithin(missing, budgetMs);
  return new Map([...cached, ...(await readCache(missing))]);
}

export async function getForYou(
  user: Pick<User, "id" | "timezone">,
  fetchBudgetMs = FETCH_BUDGET_MS,
): Promise<ForYouResponse> {
  const today = getTimezoneDateKey(new Date(), user.timezone);
  const [statuses, todaysShows, newSeasons, [set]] = await Promise.all([
    db
      .select({
        tmdbId: userContentStatus.tmdbId,
        contentType: userContentStatus.contentType,
        status: userContentStatus.status,
        updatedAt: userContentStatus.updatedAt,
      })
      .from(userContentStatus)
      .where(eq(userContentStatus.userId, user.id)),
    loadTodaysShows(user.id, today),
    loadNewSeasons(user.id, today),
    db
      .select()
      .from(userRecommendations)
      .where(eq(userRecommendations.userId, user.id)),
  ]);
  const tracked = new Map(statuses.map((row) => [titleKey(row), row]));

  const scheduled = todaysShows.map(({ tmdbId, lastWatchedAt }) => ({
    tmdbId,
    watchedToday:
      lastWatchedAt !== null &&
      getTimezoneDateKey(lastWatchedAt, user.timezone) === today,
  }));
  const nextEpisodes = await getNextEpisodes(
    user.id,
    scheduled.filter((s) => !s.watchedToday).map((s) => s.tmdbId),
    today,
  );
  const shownToday = scheduled.filter(
    (show) => show.watchedToday || nextEpisodes.get(show.tmdbId) !== "notOut",
  );
  const todaysIds = new Set(shownToday.map((show) => show.tmdbId));
  const seasons = newSeasons.filter((row) => !todaysIds.has(row.tmdb_id));
  const suggestions = (set?.items ?? [])
    .filter((item) => !tracked.has(titleKey(item)))
    .map((item) => {
      const status = item.like && tracked.get(titleKey(item.like))?.status;
      const likeable = status && LIKEABLE.has(status);
      return { ...item, like: likeable ? item.like : null };
    });

  const content = await loadContent(
    [
      ...[...todaysIds, ...seasons.map((row) => row.tmdb_id)].map((tmdbId) => ({
        tmdbId,
        contentType: ContentType.TV,
      })),
      ...suggestions,
      ...suggestions.flatMap(({ like }) => like ?? []),
    ],
    fetchBudgetMs,
  );
  const contentOf = (key: string): TMDBContent[] => {
    const details = content.get(key);
    if (!details) return [];
    const row = tracked.get(key);
    return [
      {
        ...details,
        watchStatus: (row?.status as WatchStatusEnum) ?? null,
        statusUpdatedAt: row?.updatedAt.toISOString() ?? null,
      },
    ];
  };

  const todaysItems = shownToday
    .flatMap(({ tmdbId, watchedToday }): (ForYouItem & { kind: "today" })[] => {
      const next = nextEpisodes.get(tmdbId);
      return contentOf(showKey(tmdbId)).map((details) => ({
        kind: "today",
        content: details,
        episode: typeof next === "object" ? next : null,
        watched: watchedToday,
      }));
    })
    .sort(
      (a, b) =>
        Number(a.watched) - Number(b.watched) ||
        a.content.title.localeCompare(b.content.title),
    );
  const seasonItems = seasons.flatMap((row): ForYouItem[] =>
    contentOf(showKey(row.tmdb_id)).map((details) => ({
      kind: "newSeason",
      content: details,
      season: row.season,
    })),
  );
  const suggestedItems = suggestions.flatMap((item): ForYouItem[] =>
    contentOf(titleKey(item)).map((details) => {
      const like = item.like && content.get(titleKey(item.like))?.title;
      return {
        kind: "recommendation",
        content: details,
        // A remake can share its name, and "Dune, like Dune" says nothing.
        like: like && like !== details.title ? like : null,
      };
    }),
  );

  const followed = [...todaysItems, ...seasonItems];
  const tracksAnything = statuses.some(
    (row) => row.status !== WatchStatus.DROPPED,
  );
  const due = isDue(set, statuses);

  return {
    today,
    items: [
      ...followed,
      ...suggestedItems.slice(0, Math.max(0, GRID_SIZE - followed.length)),
    ],
    tracksAnything,
    recommendations: !due ? "ready" : set?.computedAt ? "due" : "missing",
  };
}
