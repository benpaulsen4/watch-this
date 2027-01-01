import { and, eq, isNull, ne, sql } from "drizzle-orm";

import { db, titleReleases, userContentStatus, WatchStatus } from "@/lib/db";

import type { TitleKey } from "./refresh";

const HOUR_MS = 60 * 60 * 1000;
/** Under a day, so a run that starts a little early still sees yesterday's titles. */
const ACTIVE_MAX_AGE_MS = 20 * HOUR_MS;
const SETTLED_MAX_AGE_MS = 30 * 24 * HOUR_MS;

/**
 * Every followed title whose dates should be fetched again, never-fetched first
 * and then oldest. Titles that can still change are due daily, the rest monthly.
 */
export async function listDueTitles(now = new Date()): Promise<TitleKey[]> {
  const activeBefore = new Date(now.getTime() - ACTIVE_MAX_AGE_MS);
  const settledBefore = new Date(now.getTime() - SETTLED_MAX_AGE_MS);
  const today = now.toISOString().slice(0, 10);

  const rows = await db.execute<{ tmdb_id: number; content_type: string }>(sql`
    select f.tmdb_id, f.content_type
    from (
      select distinct tmdb_id, content_type
      from user_content_status
      where status <> ${WatchStatus.DROPPED}
    ) f
    left join title_releases r
      on r.tmdb_id = f.tmdb_id and r.content_type = f.content_type
    where r.id is null
      or r.fetched_at < ${settledBefore.toISOString()}::timestamptz
      or (
        r.fetched_at < ${activeBefore.toISOString()}::timestamptz
        and case f.content_type
          when 'tv' then r.tmdb_status not in ('Ended', 'Canceled')
          else r.tmdb_status not in ('Released', 'Canceled')
            or r.primary_date > ${today}::date - interval '12 months'
        end
      )
    order by r.fetched_at asc nulls first, f.tmdb_id
  `);

  return rows.map((row) => ({
    tmdbId: row.tmdb_id,
    contentType: row.content_type as TitleKey["contentType"],
  }));
}

/** The user's followed titles whose dates have never been fetched. */
export async function listMissingTitles(userId: string): Promise<TitleKey[]> {
  const rows = await db
    .select({
      tmdbId: userContentStatus.tmdbId,
      contentType: userContentStatus.contentType,
    })
    .from(userContentStatus)
    .leftJoin(
      titleReleases,
      and(
        eq(titleReleases.tmdbId, userContentStatus.tmdbId),
        eq(titleReleases.contentType, userContentStatus.contentType),
      ),
    )
    .where(
      and(
        eq(userContentStatus.userId, userId),
        ne(userContentStatus.status, WatchStatus.DROPPED),
        isNull(titleReleases.id),
      ),
    )
    .orderBy(userContentStatus.createdAt);

  return rows as TitleKey[];
}
