import { sql } from "drizzle-orm";

import { ContentType, db, WatchStatus } from "@/lib/db";

/**
 * Moves every completed show that has returned back to Watching: one with an
 * episode that aired after the day it was completed, on or before today, which
 * the user has not ticked. Days are the user's own.
 *
 * The only place a returning show is detected. Returns how many moved.
 */
export async function reopenReturnedShows(now = new Date()): Promise<number> {
  const instant = sql`${now.toISOString()}::timestamptz`;

  // Postgres rejects a zone it does not know, and one stale profile must not
  // fail the update for everyone.
  const reopened = await db.execute(sql`
    with viewers as materialized (
      select u.id, coalesce(z.name, 'UTC') as zone
      from users u
      left join pg_timezone_names z on z.name = u.timezone
    )
    update user_content_status s
    set status = ${WatchStatus.WATCHING}, updated_at = ${instant}
    from viewers v
    where v.id = s.user_id
      and s.content_type = ${ContentType.TV}
      and s.status = ${WatchStatus.COMPLETED}
      and exists (
        select 1
        from episode_releases e
        where e.tmdb_id = s.tmdb_id
          and e.season_number >= 1
          and e.air_date > (s.updated_at at time zone v.zone)::date
          and e.air_date <= (${instant} at time zone v.zone)::date
          and not exists (
            select 1
            from episode_watch_status w
            where w.user_id = s.user_id
              and w.tmdb_id = e.tmdb_id
              and w.season_number = e.season_number
              and w.episode_number = e.episode_number
              and w.watched
          )
      )
    returning s.id
  `);

  return reopened.length;
}
