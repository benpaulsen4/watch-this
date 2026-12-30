import { and, eq, gte, inArray } from "drizzle-orm";

import { db, episodeReleases, episodeWatchStatus } from "../db";

export interface EpisodeProgress {
  airDate: string | null;
  watched: boolean;
}

/**
 * True when there is nothing to watch yet: every aired episode is ticked and
 * another is dated after today. With no dates, false.
 */
export function isCaughtUp(
  episodes: EpisodeProgress[],
  today: string,
): boolean {
  let hasNext = false;
  for (const { airDate, watched } of episodes) {
    if (!airDate) continue;
    if (airDate > today) hasNext = true;
    else if (!watched) return false;
  }
  return hasNext;
}

/** Each show's stored episodes and whether the user has ticked them. */
export async function getEpisodeProgress(
  userId: string,
  showIds: number[],
): Promise<Map<number, EpisodeProgress[]>> {
  const progress = new Map<number, EpisodeProgress[]>();
  if (showIds.length === 0) return progress;

  const rows = await db
    .select({
      tmdbId: episodeReleases.tmdbId,
      airDate: episodeReleases.airDate,
      watched: episodeWatchStatus.watched,
    })
    .from(episodeReleases)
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
        inArray(episodeReleases.tmdbId, showIds),
        gte(episodeReleases.seasonNumber, 1),
      ),
    );

  for (const { tmdbId, airDate, watched } of rows) {
    const episodes = progress.get(tmdbId) ?? [];
    episodes.push({ airDate, watched: watched ?? false });
    progress.set(tmdbId, episodes);
  }
  return progress;
}
